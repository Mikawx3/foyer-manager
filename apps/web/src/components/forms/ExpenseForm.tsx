import { zodResolver } from "@hookform/resolvers/zod";
import type { Category, Expense, Tenant } from "@foyer/types";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useForm, Controller } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { ExpenseParticipantSplits, isCustomSplitValid } from "../expenses/ExpenseParticipantSplits.tsx";
import {
  CategoryGrid,
  ChoiceLine,
  PayerChoice,
  SharingChoice,
  type ExpenseSharing,
} from "../app/ExpenseChoices.tsx";
import { mutedText, mainButton } from "../app/screen-classes.ts";
import { useFormat } from "../../hooks/useFormat.ts";
import { useIsDesktop } from "../../hooks/useIsDesktop.ts";
import { resolveDefaultSplits } from "../../lib/api.ts";
import { readGuestMemberSession } from "../../lib/guest-member.ts";
import {
  resolveBankParticipants,
  resolveExpenseFormDefaults,
  saveBankParticipants,
  saveExpenseFormDefaults,
  subscribeExpenseFormDefaults,
} from "../../lib/expense-form-defaults.ts";
import { todayValue } from "../../lib/expense-list-filters.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { redistributeSplits } from "../../lib/redistribute-splits.ts";
import { equalSplitPercentages } from "../../lib/split-percentages.ts";
import { safePercentage } from "../../lib/smart-percentages.ts";
import {
  createExpenseSchema,
  updateExpenseSchema,
  type CreateExpenseForm,
  type UpdateExpenseForm,
} from "../../lib/schemas.ts";
import { btnSecondary } from "../../lib/ui-classes.ts";
import { FormField, inputClassName } from "./FormField.tsx";
import { CalculableAmountInput } from "./CalculableAmountInput.tsx";

type ExpenseFormValues = CreateExpenseForm | UpdateExpenseForm;

interface ExpenseFormProps {
  householdId: string;
  categories: Category[];
  tenants: Tenant[];
  isSolo?: boolean;
  onSubmit: (data: ExpenseFormValues) => void | Promise<void>;
  isPending: boolean;
  onCreateCategory?: (input: { name: string }) => Promise<Category>;
  variant?: "create" | "edit";
  initialExpense?: Expense;
  initialParticipantIds?: string[];
  initialSplits?: { tenantId: string; percentage: number }[];
  /** Create mode: values of a bank line to start from. */
  prefill?: { amount: number; description: string; date: string; paidByTenantId?: string | null };
}

export function ExpenseForm({
  householdId,
  categories,
  tenants,
  isSolo = false,
  onSubmit,
  isPending,
  onCreateCategory,
  variant = "create",
  initialExpense,
  initialParticipantIds,
  initialSplits,
  prefill,
}: ExpenseFormProps) {
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tValidation } = useTranslation("validation");
  const { t: tApp } = useTranslation("app");
  const { formatCurrency } = useFormat();
  const isDesktop = useIsDesktop();
  const schema = useMemo(
    () => (variant === "edit" ? updateExpenseSchema(tValidation) : createExpenseSchema(tValidation)),
    [tValidation, variant],
  );

  const today = todayValue();
  const allTenantIds = useMemo(() => tenants.map((tenant) => tenant.id), [tenants]);
  const tenantIdsKey = allTenantIds.join(",");
  const soleTenantId = allTenantIds[0] ?? "";
  const prefillPaidBy =
    prefill?.paidByTenantId && allTenantIds.includes(prefill.paidByTenantId)
      ? prefill.paidByTenantId
      : null;
  // The person filling the form is the likely payer when nothing is remembered yet.
  const selfTenantId =
    tenants.find((tenant) => tenant.isCurrentUser)?.id ??
    readGuestMemberSession(householdId)?.tenantId;
  const likelyPayer = selfTenantId && allTenantIds.includes(selfTenantId) ? selfTenantId : "";
  const prefillDate = prefill?.date ?? null;
  const fromBank = prefill !== undefined;

  /** What the form starts from: the last choices, except what the bank line already tells. */
  const resolveDefaults = () => {
    const remembered = resolveExpenseFormDefaults(householdId, allTenantIds, today);
    const payer = prefillPaidBy ?? (remembered.paidByTenantId || likelyPayer);
    return {
      paidByTenantId: payer,
      participantIds: fromBank
        ? resolveBankParticipants(householdId, allTenantIds, payer)
        : remembered.participantIds,
      date: prefillDate ?? remembered.date,
    };
  };
  const rememberedDefaults = variant === "create" && !isSolo ? resolveDefaults() : null;

  const defaultValues: ExpenseFormValues =
    variant === "edit" && initialExpense
      ? {
          amount: initialExpense.amount,
          description: initialExpense.description,
          categoryId: initialExpense.categoryId,
          paidByTenantId: initialExpense.paidByTenantId,
          date: initialExpense.date.slice(0, 10),
          splitMode: initialExpense.splitMode,
          splits: initialSplits ?? [],
          participantIds: initialParticipantIds ?? allTenantIds,
        }
      : {
          amount: prefill?.amount ?? Number.NaN,
          description: prefill?.description ?? "",
          categoryId: "",
          paidByTenantId: rememberedDefaults?.paidByTenantId ?? prefillPaidBy ?? likelyPayer,
          householdId,
          date: rememberedDefaults?.date ?? prefillDate ?? today,
          splitMode: "default",
          splits: [],
          participantIds: rememberedDefaults?.participantIds ?? allTenantIds,
        };

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    control,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(schema),
    defaultValues,
  });

  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>(
    variant === "edit"
      ? (initialParticipantIds ?? allTenantIds)
      : (rememberedDefaults?.participantIds ?? allTenantIds),
  );
  const [useAutoSplit, setUseAutoSplit] = useState(
    initialExpense ? initialExpense.splitMode === "default" : true,
  );
  const [newCategoryMode, setNewCategoryMode] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [customSharing, setCustomSharing] = useState(false);
  const [createCategoryError, setCreateCategoryError] = useState<string | null>(null);

  const amount = watch("amount") ?? 0;
  const categoryId = watch("categoryId") ?? "";
  const paidByTenantId = watch("paidByTenantId") ?? "";
  const formSplits = watch("splits") ?? [];

  useEffect(() => {
    if (variant === "edit") {
      setSelectedParticipantIds(initialParticipantIds ?? allTenantIds);
    }
  }, [variant, initialParticipantIds, allTenantIds]);

  useEffect(() => {
    if (variant === "create") {
      setValue("householdId", householdId);
    }
  }, [householdId, setValue, variant]);

  useEffect(() => {
    if (isSolo && soleTenantId) {
      setValue("paidByTenantId", soleTenantId);
      setSelectedParticipantIds([soleTenantId]);
    }
  }, [isSolo, soleTenantId, setValue]);

  useEffect(() => {
    if (variant !== "create" || isSolo) {
      return;
    }

    const applyDefaults = () => {
      const defaults = resolveDefaults();
      setValue("paidByTenantId", defaults.paidByTenantId);
      setValue("date", defaults.date);
      setValue("participantIds", defaults.participantIds);
      setSelectedParticipantIds(defaults.participantIds);
    };

    applyDefaults();
    return subscribeExpenseFormDefaults((changedHouseholdId) => {
      if (changedHouseholdId === householdId) {
        applyDefaults();
      }
    });
  }, [
    variant,
    isSolo,
    householdId,
    tenantIdsKey,
    today,
    setValue,
    allTenantIds,
    prefillPaidBy,
    prefillDate,
    likelyPayer,
  ]);

  const resolvedRulesQuery = useQuery({
    queryKey: queryKeys.resolvedDefaultSplits(householdId, categoryId),
    queryFn: () => resolveDefaultSplits(householdId, categoryId),
    enabled: Boolean(householdId) && Boolean(categoryId),
  });

  const autoPreview = useMemo(() => {
    if (!categoryId || selectedParticipantIds.length === 0 || amount <= 0) {
      return [];
    }
    const baseRules = resolvedRulesQuery.data ?? [];
    return redistributeSplits(tenants, selectedParticipantIds, baseRules, amount);
  }, [
    amount,
    categoryId,
    resolvedRulesQuery.data,
    selectedParticipantIds,
    tenants,
  ]);

  const selectedTenants = useMemo(
    () => tenants.filter((tenant) => selectedParticipantIds.includes(tenant.id)),
    [tenants, selectedParticipantIds],
  );

  const customPercentageValues = useMemo(() => {
    return Object.fromEntries(
      selectedTenants.map((tenant) => {
        const split = formSplits.find((entry) => entry.tenantId === tenant.id);
        return [tenant.id, safePercentage(split?.percentage ?? 0)];
      }),
    );
  }, [formSplits, selectedTenants]);

  useEffect(() => {
    if (!useAutoSplit && selectedTenants.length > 0) {
      if (formSplits.length === 0) {
        const percentages = equalSplitPercentages(selectedTenants.length);
        setValue(
          "splits",
          selectedTenants.map((tenant, index) => ({
            tenantId: tenant.id,
            percentage: percentages[index] ?? 0,
          })),
        );
      }
    }
  }, [formSplits.length, useAutoSplit, selectedTenants, setValue]);

  const handleUseAutoSplitChange = (auto: boolean) => {
    setUseAutoSplit(auto);
    if (!auto && selectedTenants.length > 0) {
      const splits =
        autoPreview.length > 0
          ? autoPreview.map((row) => ({
              tenantId: row.tenantId,
              percentage: safePercentage(row.percentage),
            }))
          : selectedTenants.map((tenant, index) => ({
              tenantId: tenant.id,
              percentage: safePercentage(equalSplitPercentages(selectedTenants.length)[index] ?? 0),
            }));
      setValue("splits", splits);
    }
  };

  const toggleParticipant = (tenantId: string) => {
    setSelectedParticipantIds((current) => {
      if (current.includes(tenantId)) {
        if (current.length <= 1) {
          return current;
        }
        return current.filter((id) => id !== tenantId);
      }
      return [...current, tenantId];
    });
  };

  const allParticipantsSelected =
    selectedParticipantIds.length === allTenantIds.length &&
    allTenantIds.every((id) => selectedParticipantIds.includes(id));

  const buildPayload = (data: ExpenseFormValues): ExpenseFormValues => {
    if (isSolo && soleTenantId) {
      return {
        ...data,
        paidByTenantId: soleTenantId,
        splitMode: "default",
        participantIds: [soleTenantId],
        splits: undefined,
      };
    }

    const participantIds = selectedParticipantIds;

    if (useAutoSplit) {
      if (allParticipantsSelected) {
        return {
          ...data,
          splitMode: "default",
          participantIds,
          splits: undefined,
        };
      }
      return {
        ...data,
        splitMode: "custom",
        participantIds,
        splits: autoPreview.map((row) => ({
          tenantId: row.tenantId,
          percentage: row.percentage,
        })),
      };
    }

    return {
      ...data,
      splitMode: "custom",
      participantIds,
      splits: selectedTenants.map((tenant) => ({
        tenantId: tenant.id,
        percentage: safePercentage(customPercentageValues[tenant.id] ?? 0),
      })),
    };
  };

  const confirmNewCategory = async (): Promise<Category | null> => {
    const trimmedName = newCategoryName.trim();
    if (!onCreateCategory || trimmedName.length === 0) {
      return null;
    }
    setCreatingCategory(true);
    setCreateCategoryError(null);
    try {
      const created = await onCreateCategory({ name: trimmedName });
      setValue("categoryId", created.id);
      setNewCategoryMode(false);
      setNewCategoryName("");
      return created;
    } catch (error) {
      setCreateCategoryError(
        error instanceof Error ? error.message : t("createCategoryFailed"),
      );
      return null;
    } finally {
      setCreatingCategory(false);
    }
  };

  const submitExpense = async (data: ExpenseFormValues) => {
    let payload = buildPayload(data);
    if (variant === "create" && newCategoryMode) {
      const created = await confirmNewCategory();
      if (!created) {
        return;
      }
      payload = { ...payload, categoryId: created.id };
    }
    try {
      await onSubmit(payload);
    } catch {
      return;
    }
    if (variant === "create") {
      const nextPaidBy = isSolo ? soleTenantId : payload.paidByTenantId;
      const nextParticipants = isSolo
        ? soleTenantId
          ? [soleTenantId]
          : allTenantIds
        : (payload.participantIds ?? allTenantIds);
      const nextDate = payload.date;

      if (!isSolo && fromBank) {
        saveBankParticipants(householdId, {
          paidByTenantId: nextPaidBy,
          participantIds: nextParticipants,
        });
      } else if (!isSolo) {
        saveExpenseFormDefaults(
          householdId,
          { paidByTenantId: nextPaidBy, participantIds: nextParticipants, date: nextDate },
          today,
        );
      }

      reset({
        description: "",
        categoryId: "",
        paidByTenantId: nextPaidBy,
        householdId,
        date: nextDate,
        splitMode: "default",
        splits: [],
        participantIds: nextParticipants,
        amount: Number.NaN,
      });
      setSelectedParticipantIds(nextParticipants);
      setUseAutoSplit(true);
      setCustomSharing(false);
      setNewCategoryMode(false);
      setNewCategoryName("");
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (newCategoryMode && variant === "create") {
      const valid = await trigger(["amount", "description", "paidByTenantId", "date"]);
      if (!valid) {
        return;
      }
      await submitExpense(getValues());
      return;
    }
    void handleSubmit(submitExpense)(event);
  };

  const selectedTenantIds = selectedTenants.map((tenant) => tenant.id);
  const customValid = isCustomSplitValid(useAutoSplit, customPercentageValues, selectedTenantIds);

  const buttonLabel = isPending
    ? tCommon("saving")
    : t(variant === "edit" ? "saveChanges" : "createExpense");

  const submitDisabled =
    isPending ||
    creatingCategory ||
    tenants.length === 0 ||
    !customValid ||
    selectedParticipantIds.length === 0 ||
    (!newCategoryMode && categories.length === 0) ||
    (newCategoryMode ? newCategoryName.trim().length === 0 : categoryId === "");

  const newCategoryField = (
    <FormField label={tCommon("category")} error={errors.categoryId?.message}>
      <div className="space-y-2">
        <div className="flex gap-2">
          <input
            className={inputClassName}
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") {
                return;
              }
              event.preventDefault();
              void confirmNewCategory();
            }}
            placeholder={t("newCategoryNamePlaceholder")}
            disabled={creatingCategory}
            autoFocus
          />
          <button
            type="button"
            className={`${btnSecondary} shrink-0 px-3`}
            disabled={creatingCategory || newCategoryName.trim().length === 0}
            onClick={() => {
              void confirmNewCategory();
            }}
          >
            {creatingCategory ? tCommon("creating") : t("confirmCategory")}
          </button>
        </div>
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => {
            setNewCategoryMode(false);
            setNewCategoryName("");
            setCreateCategoryError(null);
          }}
        >
          {t("pickExistingCategory")}
        </button>
        {createCategoryError && (
          <p className="text-sm text-negative">{createCategoryError}</p>
        )}
      </div>
    </FormField>
  );

  const showSplits = tenants.length > 0 && !isSolo;

  const participantSplits = (
    <ExpenseParticipantSplits
      tenants={tenants}
      selectedParticipantIds={selectedParticipantIds}
      onToggleParticipant={toggleParticipant}
      useAutoSplit={useAutoSplit}
      onUseAutoSplitChange={handleUseAutoSplitChange}
      autoPreview={autoPreview}
      expenseAmount={Number(amount) || 0}
      customPercentageValues={customPercentageValues}
      onCustomPercentagesChange={(values) => {
        setValue(
          "splits",
          selectedTenants.map((tenant) => ({
            tenantId: tenant.id,
            percentage: safePercentage(values[tenant.id] ?? 0),
          })),
        );
      }}
      splitsError={errors.splits?.message}
    />
  );

  const sharing: ExpenseSharing = customSharing || !useAutoSplit
    ? "custom"
    : allParticipantsSelected
      ? "shared"
      : selectedParticipantIds.length === 1 && selectedParticipantIds[0] === paidByTenantId
        ? "personal"
        : "custom";

  const changePayer = (tenantId: string) => {
    setValue("paidByTenantId", tenantId, { shouldDirty: true, shouldValidate: true });
    if (sharing === "personal") {
      setSelectedParticipantIds([tenantId]);
    }
  };

  const changeSharing = (next: ExpenseSharing) => {
    setCustomSharing(next === "custom");
    if (next === "custom") {
      return;
    }
    setUseAutoSplit(true);
    if (next === "shared") {
      setSelectedParticipantIds(allTenantIds);
      return;
    }
    const payer = paidByTenantId || likelyPayer || soleTenantId;
    setValue("paidByTenantId", payer, { shouldValidate: true });
    setSelectedParticipantIds([payer]);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {variant === "create" && <input type="hidden" {...register("householdId")} />}
      <input type="hidden" {...register("splitMode")} />
      <input
        type="hidden"
        {...register("paidByTenantId")}
        {...(isSolo && { value: soleTenantId })}
      />
      {/* One column on a phone; on a computer the categories stand on the right. */}
      <div className="space-y-5 desk:grid desk:grid-cols-2 desk:grid-rows-[auto_1fr] desk:gap-x-10 desk:gap-y-5 desk:space-y-0">
        <div className="space-y-5">
          <div>
            <Controller
              name="amount"
              control={control}
              render={({ field }) => (
                <div className="relative text-center">
                  <label htmlFor="expense-amount" className={`text-sm font-medium ${mutedText}`}>
                    {tApp("amountInEuros")}
                  </label>
                  <CalculableAmountInput
                    id="expense-amount"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="0"
                    localized
                    autoFocus={isDesktop}
                    className="w-full border-0 bg-transparent p-0 text-center text-[56px] leading-tight font-bold tracking-[-0.04em] text-stone-900 placeholder:text-stone-400 focus:ring-0 focus:outline-none"
                    aria-invalid={errors.amount !== undefined}
                  />
                </div>
              )}
            />
            {errors.amount?.message && (
              <p className="text-center text-sm text-negative">{errors.amount.message}</p>
            )}
          </div>
          <div>
            <input
              className={inputClassName}
              placeholder={tApp("whatFor")}
              aria-label={tCommon("description")}
              aria-invalid={errors.description !== undefined}
              autoComplete="off"
              enterKeyHint="done"
              {...register("description")}
            />
            {errors.description?.message && (
              <p className="mt-1 text-sm text-negative">{errors.description.message}</p>
            )}
          </div>
        </div>
        <div className="desk:col-start-2 desk:row-span-2 desk:row-start-1">
          {newCategoryMode ? (
            newCategoryField
          ) : (
            <>
              <input type="hidden" {...register("categoryId")} />
              <CategoryGrid
                categories={categories}
                value={categoryId}
                onChange={(id) =>
                  setValue("categoryId", id, { shouldDirty: true, shouldValidate: true })
                }
                onCreate={
                  onCreateCategory && variant === "create"
                    ? () => {
                        setNewCategoryMode(true);
                        setValue("categoryId", "");
                      }
                    : undefined
                }
                error={errors.categoryId?.message}
              />
            </>
          )}
        </div>
        <div className="space-y-2.5">
          {showSplits && (
            <>
              <ChoiceLine label={tCommon("paidBy")} error={errors.paidByTenantId?.message}>
                <PayerChoice
                  tenants={tenants}
                  selfTenantId={selfTenantId}
                  value={paidByTenantId}
                  onChange={changePayer}
                />
              </ChoiceLine>
              <ChoiceLine label={tApp("sharing")}>
                <SharingChoice value={sharing} onChange={changeSharing} />
              </ChoiceLine>
            </>
          )}
          {showSplits && sharing === "shared" && autoPreview.length > 1 && (
            <p className={`text-right text-[13px] tabular-nums ${mutedText}`}>
              {autoPreview
                .map(
                  (row) =>
                    `${tenants.find((tenant) => tenant.id === row.tenantId)?.name ?? ""} ${formatCurrency(row.amount)}`,
                )
                .join(" · ")}
            </p>
          )}
          {showSplits && sharing === "custom" && participantSplits}
          <ChoiceLine label={tCommon("date")} error={errors.date?.message}>
            <input
              className={`${inputClassName} appearance-none`}
              type="date"
              aria-label={tCommon("date")}
              {...register("date")}
            />
          </ChoiceLine>
        </div>
      </div>
      {/* Stays in reach under the thumb while the rest of the form scrolls behind it. */}
      <div className="sticky -bottom-6 z-10 -mx-5 -mb-6 bg-surface px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button type="submit" disabled={submitDisabled} className={mainButton}>
          {buttonLabel}
        </button>
      </div>
    </form>
  );
}
