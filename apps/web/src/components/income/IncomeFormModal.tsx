import type { IncomeTemplate, ResolvedIncome, Tenant } from "@foyer/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { CalculableAmountInput } from "../forms/CalculableAmountInput.tsx";
import { FormField, phoneFieldClassName } from "../forms/FormField.tsx";
import { Modal } from "../ui/Modal.tsx";
import { ConfirmModal } from "../ui/ConfirmModal.tsx";
import {
  createIncome,
  createIncomeTemplate,
  deleteIncome,
  deleteIncomeTemplate,
  getApiErrorMessage,
  updateIncome,
  updateIncomeTemplate,
} from "../../lib/api.ts";
import {
  createIncomeSchema,
  createIncomeTemplateSchema,
  updateIncomeSchema,
  updateIncomeTemplateSchema,
  type CreateIncomeForm,
  type CreateIncomeTemplateForm,
  type UpdateIncomeForm,
  type UpdateIncomeTemplateForm,
} from "../../lib/schemas.ts";
import { mutationToastHandlers } from "../../lib/toast.ts";
import { btnPrimary, btnSecondary, inlineError } from "../../lib/ui-classes.ts";

const fieldClass = `w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm phone:py-3 ${phoneFieldClassName}`;

const LABEL_PRESETS = ["salary", "freelance", "benefits", "other"] as const;

export type IncomeFormMode =
  | "create-recurring"
  | "create-month"
  | "edit-template"
  | "edit-resolved";

interface IncomeFormModalProps {
  open: boolean;
  onClose: () => void;
  householdId: string;
  month: string;
  tenants: Tenant[];
  formMode: IncomeFormMode;
  editingResolved?: ResolvedIncome | null;
  editingTemplate?: IncomeTemplate | null;
  initialTenantId?: string;
  /** Incomes resolved for `month`, used to avoid re-using a label a member already has. */
  existingIncomes?: ResolvedIncome[];
  /** Recurring incomes (active or paused), same purpose as `existingIncomes`. */
  templates?: IncomeTemplate[];
}

function normalizeLabel(label: string): string {
  return label.trim().toLocaleLowerCase();
}

export function IncomeFormModal({
  open,
  onClose,
  householdId,
  month,
  tenants,
  formMode,
  editingResolved = null,
  editingTemplate = null,
  initialTenantId,
  existingIncomes = [],
  templates = [],
}: IncomeFormModalProps) {
  const { t } = useTranslation("income");
  const { t: tCommon } = useTranslation("common");
  const { t: tValidation } = useTranslation("validation");
  const { t: tToast } = useTranslation("toast");
  const queryClient = useQueryClient();

  const isRecurringMode = formMode === "create-recurring" || formMode === "edit-template";

  const [labelPreset, setLabelPreset] = useState<string>("salary");
  const [customLabel, setCustomLabel] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [recurring, setRecurring] = useState(formMode === "create-recurring");
  const [labelError, setLabelError] = useState<string | null>(null);

  /**
   * Labels a member already uses (this month or as a recurring income). A member can have
   * several incomes, summed in the stats, but each needs its own label: the API keeps one
   * income per member, month and label, and a month entry with a recurring income's label
   * replaces that recurring income instead of adding to it.
   */
  const usedLabelsFor = useCallback(
    (tenantId: string): Set<string> =>
      new Set(
        [
          ...existingIncomes.filter((income) => income.tenantId === tenantId),
          ...templates.filter((template) => template.tenantId === tenantId),
        ].map((income) => normalizeLabel(income.label)),
      ),
    [existingIncomes, templates],
  );

  const createSchema = useMemo(() => createIncomeSchema(tValidation), [tValidation]);
  const createTemplateSchema = useMemo(
    () => createIncomeTemplateSchema(tValidation),
    [tValidation],
  );
  const editSchema = useMemo(() => updateIncomeSchema(tValidation), [tValidation]);
  const editTemplateSchema = useMemo(
    () => updateIncomeTemplateSchema(tValidation),
    [tValidation],
  );

  const createForm = useForm<CreateIncomeForm>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      tenantId: initialTenantId ?? tenants[0]?.id ?? "",
      amount: 0,
      label: t("labels.salary"),
      month,
      householdId,
    },
  });

  const createTemplateForm = useForm<CreateIncomeTemplateForm>({
    resolver: zodResolver(createTemplateSchema),
    defaultValues: {
      tenantId: initialTenantId ?? tenants[0]?.id ?? "",
      amount: 0,
      label: t("labels.salary"),
      householdId,
    },
  });

  const editForm = useForm<UpdateIncomeForm>({
    resolver: zodResolver(editSchema),
    defaultValues: { amount: 0, label: "", note: "" },
  });

  const editTemplateForm = useForm<UpdateIncomeTemplateForm>({
    resolver: zodResolver(editTemplateSchema),
    defaultValues: { amount: 0, label: "", note: "" },
  });

  const resolveLabel = useCallback(
    (preset: string, custom: string): string => {
      if (preset === "other") {
        return custom.trim();
      }
      return t(`labels.${preset as (typeof LABEL_PRESETS)[number]}`);
    },
    [t],
  );

  const applyLabelPreset = (label: string) => {
    const preset = LABEL_PRESETS.find((key) => t(`labels.${key}`) === label);
    if (preset) {
      setLabelPreset(preset);
      setCustomLabel("");
    } else {
      setLabelPreset("other");
      setCustomLabel(label);
    }
  };

  /** Selects the first label preset the member does not use yet ("other" when all are taken). */
  const selectFreeLabel = (tenantId: string): string => {
    const used = usedLabelsFor(tenantId);
    const preset = LABEL_PRESETS.find(
      (key) => key !== "other" && !used.has(normalizeLabel(t(`labels.${key}`))),
    );
    const nextPreset = preset ?? "other";
    const label = preset ? t(`labels.${preset}`) : "";
    setLabelPreset(nextPreset);
    setCustomLabel("");
    setLabelError(null);
    createForm.setValue("label", label);
    createTemplateForm.setValue("label", label);
    return label;
  };

  const labelTakenMessage = (tenantId: string, label: string): string | null => {
    if (!usedLabelsFor(tenantId).has(normalizeLabel(label))) {
      return null;
    }
    const name = tenants.find((tenant) => tenant.id === tenantId)?.name ?? "";
    return tValidation("incomeLabelTaken", { name, label });
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    setRecurring(formMode === "create-recurring");
    setLabelError(null);

    if (formMode === "edit-template" && editingTemplate) {
      applyLabelPreset(editingTemplate.label);
      editTemplateForm.reset({
        amount: editingTemplate.amount,
        label: editingTemplate.label,
        note: editingTemplate.note ?? "",
      });
      return;
    }

    if (formMode === "edit-resolved" && editingResolved) {
      applyLabelPreset(editingResolved.label);
      editForm.reset({
        amount: editingResolved.amount,
        label: editingResolved.label,
        note: editingResolved.note ?? "",
      });
      return;
    }

    const tenantId = initialTenantId ?? tenants[0]?.id ?? "";
    createForm.reset({
      tenantId,
      amount: Number.NaN,
      label: t("labels.salary"),
      month,
      note: "",
      householdId,
    });
    createTemplateForm.reset({
      tenantId,
      amount: Number.NaN,
      label: t("labels.salary"),
      note: "",
      householdId,
    });
    selectFreeLabel(tenantId);
    // selectFreeLabel is left out of the deps: it only reads values listed below, and adding it
    // would reset the form on every render.
  }, [
    open,
    formMode,
    editingResolved,
    editingTemplate,
    initialTenantId,
    tenants,
    month,
    householdId,
    t,
    createForm,
    createTemplateForm,
    editForm,
    editTemplateForm,
  ]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["incomes", householdId] });
    void queryClient.invalidateQueries({ queryKey: ["income-stats", householdId] });
    void queryClient.invalidateQueries({ queryKey: ["income-templates", householdId] });
  };

  const createMutation = useMutation({
    mutationFn: (data: CreateIncomeForm) => createIncome(householdId, data),
    ...mutationToastHandlers({
      successMessage: tToast("incomeRecorded"),
      onSuccess: () => {
        invalidateAll();
        onClose();
      },
    }),
  });

  const createTemplateMutation = useMutation({
    mutationFn: (data: CreateIncomeTemplateForm) => createIncomeTemplate(householdId, data),
    ...mutationToastHandlers({
      successMessage: tToast("incomeTemplateRecorded"),
      onSuccess: () => {
        invalidateAll();
        onClose();
      },
    }),
  });

  const updateMutation = useMutation({
    mutationFn: (data: UpdateIncomeForm & { id: string }) =>
      updateIncome(householdId, data.id, {
        ...(data.amount !== undefined && { amount: data.amount }),
        ...(data.label !== undefined && { label: data.label }),
        ...(data.note !== undefined && data.note !== null && { note: data.note }),
      }),
    ...mutationToastHandlers({
      successMessage: tToast("incomeUpdated"),
      onSuccess: () => {
        invalidateAll();
        onClose();
      },
    }),
  });

  const updateTemplateMutation = useMutation({
    mutationFn: (data: UpdateIncomeTemplateForm & { id: string }) =>
      updateIncomeTemplate(householdId, data.id, {
        ...(data.amount !== undefined && { amount: data.amount }),
        ...(data.label !== undefined && { label: data.label }),
        ...(data.note !== undefined && data.note !== null && { note: data.note }),
        ...(data.active !== undefined && { active: data.active }),
      }),
    ...mutationToastHandlers({
      successMessage: tToast("incomeTemplateUpdated"),
      onSuccess: () => {
        invalidateAll();
        onClose();
      },
    }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteIncome(householdId, id),
    ...mutationToastHandlers({
      successMessage: tToast("incomeDeleted"),
      onSuccess: () => {
        invalidateAll();
        setConfirmDelete(false);
        onClose();
      },
    }),
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: (id: string) => deleteIncomeTemplate(householdId, id),
    ...mutationToastHandlers({
      successMessage: tToast("incomeTemplateDeleted"),
      onSuccess: () => {
        invalidateAll();
        setConfirmDelete(false);
        onClose();
      },
    }),
  });

  const handleCreate = createForm.handleSubmit((data) => {
    const label = resolveLabel(labelPreset, customLabel);
    if (!label) {
      setLabelError(tValidation("labelRequired"));
      return;
    }
    const taken = labelTakenMessage(data.tenantId, label);
    if (taken) {
      setLabelError(taken);
      return;
    }
    if (recurring) {
      createTemplateMutation.mutate({ ...data, label, householdId });
    } else {
      createMutation.mutate({ ...data, label });
    }
  });

  const handleCreateTemplate = createTemplateForm.handleSubmit((data) => {
    const label = resolveLabel(labelPreset, customLabel);
    if (!label) {
      setLabelError(tValidation("labelRequired"));
      return;
    }
    const taken = labelTakenMessage(data.tenantId, label);
    if (taken) {
      setLabelError(taken);
      return;
    }
    createTemplateMutation.mutate({ ...data, label });
  });

  const handleUpdateResolved = editForm.handleSubmit((data) => {
    const label = resolveLabel(labelPreset, customLabel);
    if (!label || !editingResolved) {
      return;
    }

    if (editingResolved.source === "template") {
      createMutation.mutate({
        tenantId: editingResolved.tenantId,
        amount: data.amount ?? editingResolved.amount,
        label: editingResolved.label,
        month,
        note: data.note ?? undefined,
        householdId,
      });
      return;
    }

    const overrideId = editingResolved.overrideId ?? editingResolved.id;
    updateMutation.mutate({ ...data, label, id: overrideId });
  });

  const handleUpdateTemplate = editTemplateForm.handleSubmit((data) => {
    const label = resolveLabel(labelPreset, customLabel);
    if (!label || !editingTemplate) {
      return;
    }
    updateTemplateMutation.mutate({ ...data, label, id: editingTemplate.id });
  });

  const mutationError =
    createMutation.error ??
    createTemplateMutation.error ??
    updateMutation.error ??
    updateTemplateMutation.error ??
    deleteMutation.error ??
    deleteTemplateMutation.error;

  const isPending =
    createMutation.isPending ||
    createTemplateMutation.isPending ||
    updateMutation.isPending ||
    updateTemplateMutation.isPending ||
    deleteMutation.isPending ||
    deleteTemplateMutation.isPending;

  const modalTitle =
    formMode === "edit-template"
      ? t("editRecurring")
      : formMode === "edit-resolved"
        ? t("editIncome")
        : recurring
          ? t("addIncome")
          : t("addIncome");

  const labelFields = (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-stone-700">{t("label")}</label>
      <select
        className={fieldClass}
        value={labelPreset}
        onChange={(event) => {
          const preset = event.target.value;
          setLabelPreset(preset);
          setLabelError(null);
          const label = resolveLabel(preset, customLabel);
          createForm.setValue("label", label);
          createTemplateForm.setValue("label", label);
          editForm.setValue("label", label);
          editTemplateForm.setValue("label", label);
        }}
        disabled={formMode === "edit-resolved" && editingResolved?.source === "template"}
      >
        {LABEL_PRESETS.map((key) => (
          <option key={key} value={key}>
            {t(`labels.${key}`)}
          </option>
        ))}
      </select>
      {labelPreset === "other" && (
        <input
          type="text"
          className={fieldClass}
          placeholder={t("customLabel")}
          value={customLabel}
          onChange={(event) => {
            setCustomLabel(event.target.value);
            setLabelError(null);
            const label = resolveLabel("other", event.target.value);
            createForm.setValue("label", label);
            createTemplateForm.setValue("label", label);
            editForm.setValue("label", label);
            editTemplateForm.setValue("label", label);
          }}
        />
      )}
      {labelError && <p className={inlineError}>{labelError}</p>}
    </div>
  );

  const amountInputClass =
    "w-full rounded-lg border border-border px-3 py-3 font-mono text-2xl font-semibold phone:rounded-2xl phone:border-transparent phone:bg-[#f0efea] phone:px-4 phone:font-sans phone:tabular-nums";

  return (
    <>
      <Modal title={modalTitle} open={open} onClose={onClose} fullHeightMobile>
        {formMode === "edit-template" && editingTemplate ? (
          <form className="space-y-4 p-4 phone:p-0" onSubmit={handleUpdateTemplate}>
            {labelFields}
            <FormField
              label={t("amount")}
              error={editTemplateForm.formState.errors.amount?.message}
            >
              <Controller
                control={editTemplateForm.control}
                name="amount"
                render={({ field }) => (
                  <CalculableAmountInput
                    value={field.value ?? Number.NaN}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    className={amountInputClass}
                    aria-invalid={editTemplateForm.formState.errors.amount !== undefined}
                  />
                )}
              />
            </FormField>
            <FormField label={t("note")} error={editTemplateForm.formState.errors.note?.message}>
              <textarea
                rows={2}
                className={fieldClass}
                {...editTemplateForm.register("note")}
              />
            </FormField>
            {mutationError != null ? (
              <p className={inlineError}>{getApiErrorMessage(mutationError)}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={`${btnPrimary} phone:w-full`} disabled={isPending}>
                {tCommon("save")}
              </button>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => setConfirmDelete(true)}
                disabled={isPending}
              >
                {t("deleteIncome")}
              </button>
            </div>
          </form>
        ) : formMode === "edit-resolved" && editingResolved ? (
          <form className="space-y-4 p-4 phone:p-0" onSubmit={handleUpdateResolved}>
            {editingResolved.source === "template" && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {t("monthOverride")}
              </p>
            )}
            {labelFields}
            <FormField label={t("amount")} error={editForm.formState.errors.amount?.message}>
              <Controller
                control={editForm.control}
                name="amount"
                render={({ field }) => (
                  <CalculableAmountInput
                    value={field.value ?? Number.NaN}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    className={amountInputClass}
                    aria-invalid={editForm.formState.errors.amount !== undefined}
                  />
                )}
              />
            </FormField>
            <FormField label={t("note")} error={editForm.formState.errors.note?.message}>
              <textarea
                rows={2}
                className={fieldClass}
                {...editForm.register("note")}
              />
            </FormField>
            {mutationError != null ? (
              <p className={inlineError}>{getApiErrorMessage(mutationError)}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={`${btnPrimary} phone:w-full`} disabled={isPending}>
                {tCommon("save")}
              </button>
              {editingResolved.overrideId && (
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setConfirmDelete(true)}
                  disabled={isPending}
                >
                  {t("deleteIncome")}
                </button>
              )}
            </div>
          </form>
        ) : isRecurringMode ? (
          <form className="space-y-4 p-4 phone:p-0" onSubmit={handleCreateTemplate}>
            {tenants.length > 1 && (
              <FormField
                label={t("member")}
                error={createTemplateForm.formState.errors.tenantId?.message}
              >
                <select
                  className={fieldClass}
                  {...createTemplateForm.register("tenantId", {
                    onChange: (event: { target: { value: string } }) =>
                      selectFreeLabel(event.target.value),
                  })}
                >
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.name}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
            {labelFields}
            <FormField
              label={t("amount")}
              error={createTemplateForm.formState.errors.amount?.message}
            >
              <Controller
                control={createTemplateForm.control}
                name="amount"
                render={({ field }) => (
                  <CalculableAmountInput
                    value={field.value ?? Number.NaN}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    className={amountInputClass}
                    aria-invalid={createTemplateForm.formState.errors.amount !== undefined}
                  />
                )}
              />
            </FormField>
            <FormField label={t("note")} error={createTemplateForm.formState.errors.note?.message}>
              <textarea
                rows={2}
                className={fieldClass}
                {...createTemplateForm.register("note")}
              />
            </FormField>
            <input type="hidden" {...createTemplateForm.register("householdId")} />
            <input type="hidden" {...createTemplateForm.register("label")} />
            {mutationError != null ? (
              <p className={inlineError}>{getApiErrorMessage(mutationError)}</p>
            ) : null}
            <button type="submit" className={`${btnPrimary} phone:w-full`} disabled={isPending}>
              {t("addIncome")}
            </button>
          </form>
        ) : (
          <form className="space-y-4 p-4 phone:p-0" onSubmit={handleCreate}>
            {formMode === "create-month" && (
              <div className="flex gap-4 rounded-lg border border-border p-3 text-sm phone:rounded-2xl phone:border-transparent phone:bg-[#f0efea] phone:px-4">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={recurring}
                    onChange={() => setRecurring(true)}
                  />
                  {t("everyMonth")}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={!recurring}
                    onChange={() => setRecurring(false)}
                  />
                  {t("thisMonthOnly")}
                </label>
              </div>
            )}
            {tenants.length > 1 && (
              <FormField label={t("member")} error={createForm.formState.errors.tenantId?.message}>
                <select
                  className={fieldClass}
                  {...createForm.register("tenantId", {
                    onChange: (event: { target: { value: string } }) =>
                      selectFreeLabel(event.target.value),
                  })}
                >
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.name}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
            {labelFields}
            <FormField label={t("amount")} error={createForm.formState.errors.amount?.message}>
              <Controller
                control={createForm.control}
                name="amount"
                render={({ field }) => (
                  <CalculableAmountInput
                    value={field.value ?? Number.NaN}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    className={amountInputClass}
                    aria-invalid={createForm.formState.errors.amount !== undefined}
                  />
                )}
              />
            </FormField>
            <FormField label={t("note")} error={createForm.formState.errors.note?.message}>
              <textarea
                rows={2}
                className={fieldClass}
                {...createForm.register("note")}
              />
            </FormField>
            <input type="hidden" {...createForm.register("month")} />
            <input type="hidden" {...createForm.register("householdId")} />
            <input type="hidden" {...createForm.register("label")} />
            {mutationError != null ? (
              <p className={inlineError}>{getApiErrorMessage(mutationError)}</p>
            ) : null}
            <button type="submit" className={`${btnPrimary} phone:w-full`} disabled={isPending}>
              {t("addIncome")}
            </button>
          </form>
        )}
      </Modal>
      <ConfirmModal
        isOpen={confirmDelete}
        title={t("deleteIncome")}
        message={t("deleteConfirm")}
        variant="danger"
        confirmLabel={tCommon("delete")}
        cancelLabel={tCommon("cancel")}
        onConfirm={() => {
          if (formMode === "edit-template" && editingTemplate) {
            deleteTemplateMutation.mutate(editingTemplate.id);
          } else if (editingResolved?.overrideId) {
            deleteMutation.mutate(editingResolved.overrideId);
          }
        }}
        onCancel={() => setConfirmDelete(false)}
        isLoading={deleteMutation.isPending || deleteTemplateMutation.isPending}
      />
    </>
  );
}
