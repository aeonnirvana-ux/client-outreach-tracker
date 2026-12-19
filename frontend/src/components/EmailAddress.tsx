import { createContext, Fragment, useContext, type InputHTMLAttributes } from "react";
import { ShieldCheck, ShieldX } from "lucide-react";
import type { VerificationMap } from "../api";

export const VerificationContext = createContext<VerificationMap>({});

export function EmailShield({ email }: { email: string }) {
  const status = useContext(VerificationContext)[email.trim().toLowerCase()];
  if (status !== "verified" && status !== "unverified") return null;
  const verified = status === "verified";
  const Icon = verified ? ShieldCheck : ShieldX;
  const label = verified ? "Verified" : "Unverified";
  return (
    <span title={label} role="img" aria-label={label} className="mr-1 inline-block align-text-bottom">
      <Icon aria-hidden="true" strokeWidth={2.4} className={verified
        ? "h-4 w-4 fill-emerald-50 text-emerald-600"
        : "h-4 w-4 fill-red-50 text-red-600"} />
    </span>
  );
}

export function EmailAddress({ email }: { email: string }) {
  return <>{email.split(/([,;\s]+)/).map((part, index) => (
    <Fragment key={index}><EmailShield email={part} />{part}</Fragment>
  ))}</>;
}

export function EmailInput(props: InputHTMLAttributes<HTMLInputElement> & { value: string }) {
  const labels = useContext(VerificationContext);
  const addresses = props.value.split(/[,;\s]+/).filter(Boolean);
  const marked = addresses.filter(address => labels[address.toLowerCase()]);
  if (addresses.length > 1) {
    return <>
      <input {...props} />
      {marked.length > 0 && <div className="mt-1 break-all text-xs text-slate-600">
        <EmailAddress email={marked.join(", ")} />
      </div>}
    </>;
  }
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2">
        <EmailShield email={props.value} />
      </span>
      <input {...props} style={marked.length ? { paddingLeft: "1.85rem" } : undefined} />
    </span>
  );
}
