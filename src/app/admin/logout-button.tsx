"use client";

import { useState } from "react";

export function LogoutButton() {
  const [submitting, setSubmitting] = useState(false);

  async function logout() {
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth/logout", {
        method: "POST",
      });
      if (response.ok) window.location.assign("/admin/login");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <button
      className="admin-secondary-button"
      disabled={submitting}
      onClick={logout}
      type="button"
    >
      {submitting ? "ログアウト中…" : "ログアウト"}
    </button>
  );
}
