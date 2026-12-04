import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

/**
 * Form-control surface *without* a border colour.
 *
 * `cn` is a plain join with no tailwind-merge, so two border utilities resolve
 * by CSS order, not by intent. Callers therefore add exactly one border variant.
 */
const inputBaseClass =
  "block w-full rounded-xl border bg-surface px-3 py-2.5 text-base text-ink shadow-xs transition outline-none disabled:opacity-60";

const inputBorderClass = "border-line-strong focus:border-focus focus:ring-2 focus:ring-focus";

const inputErrorBorderClass =
  "border-danger-fg focus:border-danger-fg focus:ring-2 focus:ring-danger-fg/25";

export const inputClass = cn(inputBaseClass, inputBorderClass);

export const labelClass = "mb-1.5 block text-sm font-medium text-ink-muted";

export const primaryButtonClass =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-base font-semibold text-on-brand shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink-muted shadow-xs transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60";

export const dangerButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger-line bg-surface px-4 py-2.5 text-sm font-semibold text-danger-fg shadow-xs transition hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-60";

export const smallButtonClass =
  "inline-flex min-h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink-muted transition hover:bg-surface-muted";

export const iconButtonClass =
  "inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink-muted shadow-xs transition hover:bg-surface-muted hover:text-ink";

/** Shape only: a tone supplies the surface and border together. */
const cardShellClass = "rounded-2xl border p-4 shadow-xs sm:p-5";

const cardTones = {
  surface: "border-line bg-surface",
  brand: "border-brand-soft-line bg-brand-soft",
  success: "border-success-line bg-success-soft",
} as const;

export const cardClass = cn(cardShellClass, cardTones.surface);

type FieldProps = {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  wrapperClassName?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className">;

export function Field({
  id,
  label,
  error,
  hint,
  wrapperClassName,
  ...inputProps
}: FieldProps) {
  const describedBy =
    [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={wrapperClassName}>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        className={cn(inputBaseClass, error ? inputErrorBorderClass : inputBorderClass)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...inputProps}
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-ink-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type TextareaProps = {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  wrapperClassName?: string;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "className">;

export function TextareaField({
  id,
  label,
  error,
  hint,
  wrapperClassName,
  ...textareaProps
}: TextareaProps) {
  const describedBy =
    [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={wrapperClassName}>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <textarea
        id={id}
        rows={4}
        className={cn(
          inputBaseClass,
          "min-h-24 resize-y",
          error ? inputErrorBorderClass : inputBorderClass,
        )}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...textareaProps}
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-ink-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type RadioOption = {
  value: string;
  label: string;
  description?: string;
};

export function RadioGroup({
  name,
  legend,
  options,
  defaultValue,
  hint,
  onChange,
}: {
  name: string;
  legend: string;
  options: RadioOption[];
  defaultValue?: string;
  hint?: string;
  /** Optional observer for conditional fields; the radios stay uncontrolled. */
  onChange?: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className={labelClass}>{legend}</legend>
      <div className="space-y-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3 transition has-[:checked]:border-brand has-[:checked]:ring-2 has-[:checked]:ring-brand-soft"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={defaultValue === option.value}
              onChange={onChange ? () => onChange(option.value) : undefined}
              className="mt-1 h-4 w-4 accent-brand"
            />
            <span>
              <span className="block text-sm font-medium text-ink">{option.label}</span>
              {option.description ? (
                <span className="mt-0.5 block text-sm text-ink-muted">
                  {option.description}
                </span>
              ) : null}
            </span>
          </label>
        ))}
      </div>
      {hint ? <p className="mt-1.5 text-sm text-ink-subtle">{hint}</p> : null}
    </fieldset>
  );
}

export function FormMessage({
  status,
  message,
}: {
  status: "idle" | "error" | "success";
  message?: string;
}) {
  if (!message || status === "idle") return null;

  if (status === "success") {
    return (
      <p
        role="status"
        className="rounded-xl border border-success-line bg-success-soft px-3 py-2.5 text-sm text-success-fg"
      >
        {message}
      </p>
    );
  }

  return (
    <p
      role="alert"
      className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2.5 text-sm text-danger-fg"
    >
      {message}
    </p>
  );
}

export function Card({
  children,
  className,
  tone = "surface",
}: {
  children: ReactNode;
  className?: string;
  tone?: keyof typeof cardTones;
}) {
  return <section className={cn(cardShellClass, cardTones[tone], className)}>{children}</section>;
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "brand" | "success" | "warning" | "danger";
}) {
  const tones = {
    neutral: "bg-surface-muted text-ink-muted",
    brand: "bg-brand-soft text-brand-text",
    success: "bg-success-soft text-success-fg",
    warning: "bg-warning-soft text-warning-fg",
    danger: "bg-danger-soft text-danger-fg",
  } as const;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-10 text-center">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className="mx-auto mt-1 max-w-prose text-sm text-ink-muted">{description}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warning";
  title: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5 text-sm",
        tone === "warning"
          ? "border-warning-line bg-warning-soft text-warning-fg"
          : "border-line bg-surface-muted text-ink-muted",
      )}
    >
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-0.5">{children}</div> : null}
    </div>
  );
}

export function DefinitionRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <dt className="text-sm text-ink-subtle">{label}</dt>
      <dd className="text-right text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}
