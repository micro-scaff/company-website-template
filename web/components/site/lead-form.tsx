"use client";

/**
 * 处理三类官网表单、可访问的字段错误和可以安全重试的提交。
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { LeadKind } from "@/lib/go-api";

type Field = "name" | "phone" | "email" | "company" | "country" | "intent" | "message" | "privacyAccepted" | "relatedId";
type FormCopy = Record<Field, string> & {
  contactRequired: string;
  submit: string;
  submitting: string;
  success: string;
  invalid: string;
  unavailable: string;
  closed: string;
  limited: string;
  conflict: string;
  noRelated: string;
};
type Props = {
  id: string;
  type: LeadKind;
  title: string;
  locale: string;
  labels: FormCopy;
  related?: { id: string; label: string };
  options?: { id: string; label: string }[];
  privacy?: { text: string; href?: string };
};

/**
 * 为一次提交生成不可预测的幂等标识。
 * @returns 随机的十六进制标识。
 */
function newSubmissionKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * 校验当前表单的基本必填项和任填一种的联系信息。
 * @param data 要提交的字段值。
 * @param type 表单类型。
 * @param privacy 是否要求接受隐私说明。
 * @returns 不符合条件的字段及提示类别。
 */
function validate(data: Record<Field, string | boolean>, type: LeadKind, privacy: boolean): Partial<Record<Field, "invalid" | "contactRequired">> {
  const issues: Partial<Record<Field, "invalid" | "contactRequired">> = {};
  if (!data.name) issues.name = "invalid";
  if (!data.phone && !data.email) issues.phone = "contactRequired";
  if (data.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(data.email))) issues.email = "invalid";
  if (data.phone) {
    const phone = String(data.phone);
    const digits = phone.replace(/[^\d]/g, "").length;
    if (digits < 6 || digits > 18 || !/^\+?[\d ().-]+$/.test(phone)) issues.phone = "invalid";
  }
  if (type === "partnership") {
    if (!data.company) issues.company = "invalid";
    if (!data.country) issues.country = "invalid";
    if (!data.intent) issues.intent = "invalid";
  }
  if (type === "application" && !data.relatedId) issues.relatedId = "invalid";
  if (privacy && !data.privacyAccepted) issues.privacyAccepted = "invalid";
  return issues;
}

/**
 * 输出本地化表单，并在失败时保留已输入数据和重试标识。
 * @param props 表单类型、关联对象、文案与隐私规则。
 * @returns 可提交的咨询、合作或应聘表单。
 */
export function LeadForm({ id, type, title, locale, labels, related, options, privacy }: Props) {
  const inFlight = useRef(false);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nextFocus = useRef<Field | undefined>(undefined);
  const statusRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ message: string; success?: boolean } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const companyFields = type !== "application";
  const partnership = type === "partnership";
  const needsJob = type === "application" && !related;
  const fixedRelated = type === "consultation" ? undefined : related;
  const relatedOptions = related && type === "consultation" && !options?.some(({ id }) => id === related.id)
    ? [related, ...(options ?? [])] : options;

  useEffect(() => {
    if (pending) return;
    if (nextFocus.current) {
      const field = formRef.current?.querySelector<HTMLElement>(`[name="${nextFocus.current}"]`);
      (field ?? statusRef.current)?.focus();
      nextFocus.current = undefined;
    } else if (status?.success) statusRef.current?.focus();
  }, [errors, pending, status]);

  /**
   * 提交当前内容，用相同的幂等标识安全重试网络错误。
   * @param event 当前表单事件。
   * @returns 结束本次提交后的 Promise。
   */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const fields = Object.fromEntries((["name", "phone", "email", "company", "country", "intent", "message", "relatedId"] as const)
      .map((field) => [field, String(formData.get(field) ?? "").trim()])) as Record<Exclude<Field, "privacyAccepted">, string>;
    fields.relatedId = fixedRelated?.id ?? fields.relatedId;
    const data = { ...fields, privacyAccepted: formData.has("privacyAccepted") };
    const issues = validate(data, type, Boolean(privacy));
    const invalidFields = Object.entries(issues);
    if (invalidFields.length) {
      setErrors(Object.fromEntries(invalidFields.map(([field, kind]) => [field, labels[kind]])));
      setStatus({ message: labels.invalid });
      nextFocus.current = invalidFields[0][0] as Field;
      return;
    }

    const fromHome = new URLSearchParams(window.location.search).get("source") === "home";
    const sourcePath = `${window.location.pathname}${fromHome ? "?source=home" : ""}`;
    const payload = JSON.stringify({ ...data, locale, sourcePath });
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: newSubmissionKey() };
    inFlight.current = true;
    setPending(true);
    setErrors({});
    setStatus(null);
    try {
      const response = await fetch(`/api/v1/public/leads/${type}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": attempt.current.key },
        body: payload,
        signal: AbortSignal.timeout(12000),
      });
      const result = await response.json() as { data?: { id: string }; error?: { fields?: Record<string, string> } };
      if (response.ok && result.data?.id) {
        setStatus({ message: labels.success.replace("{id}", result.data.id), success: true });
        attempt.current = null;
        form.reset();
        const association = form.elements.namedItem("relatedId");
        if (association instanceof HTMLSelectElement) association.value = "";
        return;
      }
      if (response.status === 422 || response.status === 400) {
        const knownFields = Object.keys(result.error?.fields ?? {}).filter((field): field is Field => field in data);
        setErrors(Object.fromEntries(knownFields.map((field) => [field, labels.invalid])));
        setStatus({ message: labels.invalid });
        nextFocus.current = knownFields[0];
      } else {
        if (response.status === 409) attempt.current = null;
        const message = response.status === 404 || response.status === 410 ? labels.closed
          : response.status === 429 ? labels.limited : response.status === 409 ? labels.conflict : labels.unavailable;
        setStatus({ message });
      }
    } catch {
      setStatus({ message: labels.unavailable });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  /**
   * 生成一个带可访问标签及错误说明的表单字段。
   * @param field 要显示的字段名。
   * @param settings 是否必填、类型和字符限制。
   * @returns 表单字段和错误内容。
   */
  function renderField(field: Field, settings: { type?: string; required?: boolean; maxLength?: number; autoComplete?: string } = {}) {
    const fieldId = `${id}-${field}`;
    const failure = errors[field];
    const props = { name: field, id: fieldId, autoComplete: settings.autoComplete, required: settings.required,
      "aria-invalid": Boolean(failure), "aria-describedby": failure ? `${fieldId}-error` : undefined };
    return <div className={settings.type === "textarea" ? "website-form-row website-form-span" : "website-form-row"}>
      <label htmlFor={fieldId}>{labels[field]}{settings.required && <span aria-hidden="true"> *</span>}</label>
      {settings.type === "textarea" ? <textarea {...props} rows={4} maxLength={settings.maxLength} />
        : <input {...props} type={settings.type ?? "text"} maxLength={settings.maxLength} />}
      {failure && <small className="website-field-error" id={`${fieldId}-error`}>{failure}</small>}
    </div>;
  }

  return <section className="website-panel website-wide" id={id} aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{title}</h2>
    <form ref={formRef} onSubmit={submit} noValidate className="website-form" aria-busy={pending}>
      <fieldset disabled={pending}>
        {fixedRelated ? <div className="website-form-span">
          <p>{labels.relatedId}：{fixedRelated.label}</p>
          {errors.relatedId && <small className="website-field-error">{errors.relatedId}</small>}
        </div>
          : !!relatedOptions?.length && <div className="website-form-row website-form-span">
            <label htmlFor={`${id}-relatedId`}>{labels.relatedId}{needsJob && <span aria-hidden="true"> *</span>}</label>
            <select key={needsJob ? relatedOptions.map(({ id }) => id).join(",") : undefined}
              id={`${id}-relatedId`} name="relatedId" defaultValue={related?.id ?? ""} required={needsJob} aria-invalid={Boolean(errors.relatedId)}
              aria-describedby={errors.relatedId ? `${id}-relatedId-error` : undefined}>
              <option value="" disabled={needsJob}>{labels.noRelated}</option>
              {relatedOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
            {errors.relatedId && <small className="website-field-error" id={`${id}-relatedId-error`}>{errors.relatedId}</small>}
          </div>}
        {renderField("name", { required: true, maxLength: 120, autoComplete: "name" })}
        {companyFields && renderField("company", { required: partnership, maxLength: 200, autoComplete: "organization" })}
        <p className="website-field-help website-form-span">{labels.contactRequired}</p>
        {renderField("phone", { type: "tel", maxLength: 40, autoComplete: "tel" })}
        {renderField("email", { type: "email", maxLength: 254, autoComplete: "email" })}
        {renderField("country", { required: partnership, maxLength: 100, autoComplete: "country-name" })}
        {partnership && renderField("intent", { type: "textarea", required: true, maxLength: 2000 })}
        {renderField("message", { type: "textarea", maxLength: 4000 })}
        {privacy && <div className="website-form-span">
          <label className="website-form-check" htmlFor={`${id}-privacy`}>
            <input type="checkbox" name="privacyAccepted" id={`${id}-privacy`} required aria-invalid={Boolean(errors.privacyAccepted)}
              aria-describedby={errors.privacyAccepted ? `${id}-privacy-error` : undefined} />
            <span>{labels.privacyAccepted}</span>
          </label>
          {privacy.href ? <a href={privacy.href} target="_blank" rel="noopener noreferrer">{privacy.text}</a> : <p>{privacy.text}</p>}
          {errors.privacyAccepted && <small id={`${id}-privacy-error`} className="website-field-error">{errors.privacyAccepted}</small>}
        </div>}
        <button type="submit" className="website-button">{pending ? labels.submitting : labels.submit}</button>
      </fieldset>
      <div ref={statusRef} tabIndex={-1} className={status?.success ? "website-form-success" : "website-field-error"} role="status" aria-live="polite">
        {status?.message}
      </div>
    </form>
  </section>;
}
