import { zodResolver } from "@hookform/resolvers/zod";
import type { Category, Expense, Tenant } from "@foyer/types";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useForm, Controller } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { ExpenseParticipantSplits, isCustomSplitValid } from "../expenses/ExpenseParticipantSplits.tsx";
import {
  PhoneCategoryGrid,
  PhoneChoiceLine,
  PhonePayerChoice,
  PhoneSharingChoice,
  type ExpenseSharing,
} from "../phone/PhoneExpenseChoices.tsx";
import { phoneMuted, phonePrimary } from "../phone/phone-classes.ts";
import { useFormat } from "../../hooks/useFormat.ts";
import { useIsDesktop } from "../../hooks/useIsDesktop.ts";
import { resolveDefaultSplits } from "../../lib/api.ts";
import { getCategoryDisplayName } from "../../lib/category-label.ts";
import { readGuestMemberSession } from "../../lib/guest-member.ts";
import {
  resolveExpenseFormDefaults,
  saveExpenseFormDefaults,
  subscribeExpenseFormDefaults,
} from "../../lib/expense-form-defaults.ts";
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
import { btnPrimary, btnSecondary, formCard } from "../../lib/ui-classes.ts";
import { FormField, inputClassName, selectClassName } from "./FormField.tsx";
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
  /** Create mode: values taken from elsewhere (e.g. a bank line) to start from. */
  prefill?: { amount: number; description: string; date: string; paidByTenantId?: string | null };
  title?: string;
  submitLabel?: string;
  layout?: "default" | "dialog";
  showHeading?: boolean;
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
  title,
  submitLabel,
  layout = "default",
  showHeading = true,
}: ExpenseFormProps) {
  const { t } = useTranslation("expenses");
  const { t: tCommon } = useTranslation("common");
  const { t: tValidation } = useTranslation("validation");
  const { t: tCategories } = useTranslation("categories");
  const { t: tPhone } = useTranslation("phone");
  const { formatCurrency } = useFormat();
  const isPhone = !useIsDesktop() && layout === "dialog";
  const schema = useMemo(
    () => (variant === "edit" ? updateExpenseSchema(tValidation) : createExpenseSchema(tValidation)),
    [tValidation, variant],
  );

  const today = new Date().toISOString().slice(0, 10);
  const allTenantIds = useMemo(() => tenants.map((tenant) => tenant.id), [tenants]);
  const tenantIdsKey = allTenantIds.join(",");
  const soleTenantId = allTenantIds[0] ?? "";
  const prefillPaidBy =
    prefill?.paidByTenantId && allTenantIds.includes(prefill.paidByTenantId)
      ? prefill.paidByTenantId
      : null;
  // On a phone the person holding it is the likely payer when nothing is remembered yet.
  const selfTenantId =
    tenants.find((tenant) => tenant.isCurrentUser)?.id ??
    readGuestMemberSession(householdId)?.tenantId;
  const likelyPayer =
    isPhone && selfTenantId && allTenantIds.includes(selfTenantId) ? selfTenantId : "";
  const prefillDate = prefill?.date ?? null;
  const rememberedDefaults =
    variant === "create" && !isSolo
      ? resolveExpenseFormDefaults(householdId, allTenantIds, today)
      : null;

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
          paidByTenantId: prefillPaidBy ?? (rememberedDefaults?.paidByTenantId || likelyPayer),
          householdId,
          date: prefill?.date ?? rememberedDefaults?.date ?? today,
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
      const defaults = resolveExpenseFormDefaults(householdId, allTenantIds, today);
      setValue("paidByTenantId", prefillPaidBy ?? (defaults.paidByTenantId || likelyPayer));
      setValue("date", prefillDate ?? defaults.date);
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

      // A bank line's date and payer are not what the next manual expense should start from.
      if (!isSolo && !prefill) {
        saveExpenseFormDefaults(householdId, {
          paidByTenantId: nextPaidBy,
          participantIds: nextParticipants,
          date: nextDate,
        });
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

  const heading = title ?? (variant === "edit" ? t("editExpense") : t("newExpense"));
  const buttonLabel =
    submitLabel ??
    (isPending ? tCommon("saving") : variant === "edit" ? t("saveChanges") : t("createExpense"));

  const submitDisabled =
    isPending ||
    creatingCategory ||
    tenants.length === 0 ||
    !customValid ||
    selectedParticipantIds.length === 0 ||
    (!newCategoryMode && categories.length === 0) ||
    (newCategoryMode ? newCategoryName.trim().length === 0 : categoryId === "");

  const hiddenFields = (
    <>
      {variant === "create" && <input type="hidden" {...register("householdId")} />}
      <input type="hidden" {...register("splitMode")} />
    </>
  );

  const categoryField = (
    <FormField label={tCommon("category")} error={errors.categoryId?.message}>
      {newCategoryMode ? (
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
      ) : (
        <div className="space-y-2">
          <select className={selectClassName} {...register("categoryId")} defaultValue="">
            <option value="" disabled>
              {tCommon("selectCategory")}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {getCategoryDisplayName(category, tCategories)}
              </option>
            ))}
          </select>
          {onCreateCategory && variant === "create" && (
            <button
              type="button"
              className="text-sm font-medium text-primary hover:underline"
              onClick={() => {
                setNewCategoryMode(true);
                setValue("categoryId", "");
              }}
            >
              {t("createCategoryInline")}
            </button>
          )}
        </div>
      )}
    </FormField>
  );

  const paidByField = isSolo ? (
    soleTenantId ? (
      <input type="hidden" {...register("paidByTenantId")} value={soleTenantId} />
    ) : null
  ) : (
    <FormField label={tCommon("paidBy")} error={errors.paidByTenantId?.message}>
      <select className={selectClassName} {...register("paidByTenantId")} defaultValue="">
        <option value="" disabled>
          {tCommon("selectMember")}
        </option>
        {tenants.map((tenant) => (
          <option key={tenant.id} value={tenant.id}>
            {tenant.name}
          </option>
        ))}
      </select>
    </FormField>
  );

  const showSplits = tenants.length > 0 && !isSolo;

  const detailsColumn = (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={tCommon("amount")} error={errors.amount?.message}>
          <Controller
            name="amount"
            control={control}
            render={({ field }) => (
              <CalculableAmountInput
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                aria-invalid={errors.amount !== undefined}
              />
            )}
          />
        </FormField>
        <FormField label={tCommon("date")} error={errors.date?.message}>
          <input className={inputClassName} type="date" {...register("date")} />
        </FormField>
      </div>
      <FormField label={tCommon("description")} error={errors.description?.message}>
        <input className={inputClassName} {...register("description")} />
      </FormField>
      {isSolo ? (
        <>
          {categoryField}
          {paidByField}
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {categoryField}
          {paidByField}
        </div>
      )}
    </div>
  );

  const participantSplits = (
    <ExpenseParticipantSplits
      tenants={tenants}
      selectedParticipantIds={selectedParticipantIds}
      onToggleParticipant={toggleParticipant}
      useAutoSplit={useAutoSplit}
      onUseAutoSplitChange={handleUseAutoSplitChange}
      autoPreview={autoPreview}
      hideEmptyPreview={isPhone}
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

  const splitsColumn = showSplits ? (
    <div className="md:border-l md:border-border md:pl-6">{participantSplits}</div>
  ) : null;

  const fields = showSplits ? (
    <div className="grid items-start gap-6 md:grid-cols-2">
      {detailsColumn}
      {splitsColumn}
    </div>
  ) : (
    detailsColumn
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

  const phoneFields = (
    <>
      <div>
        <Controller
          name="amount"
          control={control}
          render={({ field }) => (
            <div className="relative text-center">
              <label htmlFor="expense-amount" className={`text-sm font-medium ${phoneMuted}`}>
                {tPhone("amountInEuros")}
              </label>
              <CalculableAmountInput
                id="expense-amount"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                placeholder="0"
                localized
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
          placeholder={tPhone("whatFor")}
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
      {newCategoryMode ? (
        categoryField
      ) : (
        <>
          <input type="hidden" {...register("categoryId")} />
          <PhoneCategoryGrid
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
      <input
        type="hidden"
        {...register("paidByTenantId")}
        {...(isSolo && { value: soleTenantId })}
      />
      <div className="space-y-2.5">
        {showSplits && (
          <>
            <PhoneChoiceLine label={tCommon("paidBy")} error={errors.paidByTenantId?.message}>
              <PhonePayerChoice
                tenants={tenants}
                selfTenantId={selfTenantId}
                value={paidByTenantId}
                onChange={changePayer}
              />
            </PhoneChoiceLine>
            <PhoneChoiceLine label={tPhone("sharing")}>
              <PhoneSharingChoice value={sharing} onChange={changeSharing} />
            </PhoneChoiceLine>
          </>
        )}
        {showSplits && sharing === "shared" && autoPreview.length > 1 && (
          <p className={`text-right text-[13px] tabular-nums ${phoneMuted}`}>
            {autoPreview
              .map(
                (row) =>
                  `${tenants.find((tenant) => tenant.id === row.tenantId)?.name ?? ""} ${formatCurrency(row.amount)}`,
              )
              .join(" · ")}
          </p>
        )}
        {showSplits && sharing === "custom" && participantSplits}
        <PhoneChoiceLine label={tCommon("date")} error={errors.date?.message}>
          <input
            className={`${inputClassName} appearance-none`}
            type="date"
            aria-label={tCommon("date")}
            {...register("date")}
          />
        </PhoneChoiceLine>
      </div>
    </>
  );

  const submitButton = (
    <button
      type="submit"
      disabled={submitDisabled}
      className={isPhone ? phonePrimary : `${btnPrimary} ${layout === "dialog" ? "w-full" : ""}`}
    >
      {buttonLabel}
    </button>
  );

  const headingBlock =
    showHeading ? (
      <h3 className="text-sm font-semibold tracking-tight text-stone-900">{heading}</h3>
    ) : null;

  return (
    <form
      onSubmit={submit}
      className={layout === "dialog" ? "space-y-5" : formCard}
    >
      {headingBlock}
      {hiddenFields}
      {isPhone ? phoneFields : fields}
      {isPhone ? (
        // Stays in reach under the thumb while the rest of the form scrolls behind it.
        <div className="sticky -bottom-6 z-10 -mx-5 -mb-6 bg-surface px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {submitButton}
        </div>
      ) : (
        submitButton
      )}
    </form>
  );
}
