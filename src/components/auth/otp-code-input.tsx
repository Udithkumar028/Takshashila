"use client";

type OtpCodeInputProps = {
  value: string;
  onChange: (value: string) => void;
};

export function OtpCodeInput({ value, onChange }: OtpCodeInputProps) {
  return (
    <label className="mt-5 block text-sm font-medium">
      6-digit email code
      <input
        autoComplete="one-time-code"
        autoFocus
        inputMode="numeric"
        maxLength={6}
        pattern="[0-9]{6}"
        required
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-xl tracking-[0.4em] outline-none focus:border-[#125f48] focus:ring-2 focus:ring-[#125f48]/10"
      />
    </label>
  );
}
