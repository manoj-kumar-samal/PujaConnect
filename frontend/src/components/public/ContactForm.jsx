"use client";

import { useState } from "react";
import { Input } from "@/components/common/Input";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useLanguage } from "@/i18n/LanguageContext";

export function ContactForm() {
  const { t, language, tUi } = useLanguage();
  const [message, setMessage] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!String(form.get("name") || "").trim() || !String(form.get("message") || "").trim()) {
      setMessage(tUi("Please enter your name and a message."));
      return;
    }
    setMessage(tUi("The form is a frontend preview. This message was not sent."));
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <Input label={t("forms.name")} id="contact-name" name="name" />
      <Input label={tUi("Email or phone (optional)")} id="contact-detail" name="detail" />
      <Textarea label={tUi("Message")} id="contact-message" name="message" />
      {message && <p className={`text-sm ${message.includes("not sent") ? "text-[var(--color-success)]" : "text-[var(--color-error)]"}`} role="status">{message}</p>}
      <Button type="submit">{tUi("Submit preview")}</Button>
    </form>
  );
}
