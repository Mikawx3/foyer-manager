import type { ReactNode } from "react";

interface FormFieldProps {
  label: string;
  error?: string;
  children: ReactNode;
}

export function FormField({ label, error, children }: FormFieldProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium text-stone-700 phone:font-semibold">{label}</label>
      {children}
      {error && <p className="text-sm text-negative">{error}</p>}
    </div>
  );
}

/** Look of every field in the phone version of the app. */
export const phoneFieldClassName =
  "phone:min-h-[52px] phone:rounded-2xl phone:border-transparent phone:bg-[#f0efea] phone:px-4 phone:text-base phone:shadow-none";

export const inputClassName = `w-full min-h-11 rounded-lg border border-gray-200 bg-surface px-3 py-2.5 text-base text-stone-900 shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary md:min-h-0 md:py-2 md:text-sm ${phoneFieldClassName}`;

export const selectClassName = `${inputClassName} phone:pr-10`;
