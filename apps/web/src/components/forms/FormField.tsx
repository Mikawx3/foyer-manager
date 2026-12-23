import type { ReactNode } from "react";

interface FormFieldProps {
  label: string;
  error?: string;
  children: ReactNode;
}

export function FormField({ label, error, children }: FormFieldProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium text-stone-700 app:font-semibold">{label}</label>
      {children}
      {error && <p className="text-sm text-negative">{error}</p>}
    </div>
  );
}

/** Look of every field in the phone version of the app. */
export const appFieldClassName =
  "app:min-h-[52px] app:rounded-2xl app:border-transparent app:bg-[#f0efea] app:px-4 app:text-base app:shadow-none";

export const inputClassName = `w-full min-h-11 rounded-lg border border-gray-200 bg-surface px-3 py-2.5 text-base text-stone-900 shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary md:min-h-0 md:py-2 md:text-sm ${appFieldClassName}`;

export const selectClassName = `${inputClassName} app:pr-10`;
