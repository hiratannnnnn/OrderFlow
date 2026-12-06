"use client";

import { type FormEvent, useState } from "react";

export function LoginForm({ defaultEmail = "" }: { defaultEmail?: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/admin/auth/otp", {
        body: JSON.stringify({ email: form.get("email") }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      setMessage(
        response.ok
          ? "登録済みのメールアドレスにはログインリンクを送信しました。"
          : "現在ログインリンクを送信できません。時間をおいてお試しください。",
      );
    } catch {
      setMessage(
        "現在ログインリンクを送信できません。時間をおいてお試しください。",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor="email">メールアドレス</label>
      <input
        autoComplete="email"
        defaultValue={defaultEmail}
        id="email"
        maxLength={320}
        name="email"
        required
        type="email"
      />
      <button disabled={submitting} type="submit">
        {submitting ? "送信中…" : "ログインリンクを送信"}
      </button>
      {message === null ? null : <p aria-live="polite">{message}</p>}
    </form>
  );
}
