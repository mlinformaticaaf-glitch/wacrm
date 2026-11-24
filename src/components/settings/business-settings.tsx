"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SettingsPanelHead } from "./settings-panel-head";
import { useBusinessConfig } from "@/hooks/use-business-config";

const segments = ["retail", "clinic", "services", "repair", "beauty", "mixed", "custom"] as const;
type Segment = (typeof segments)[number];
type Form = {
  segment: Segment | "";
  legal_name: string;
  tax_id: string;
  description: string;
  phone: string;
  email: string;
  address: string;
  timezone: string;
};
const empty: Form = { segment: "", legal_name: "", tax_id: "", description: "", phone: "", email: "", address: "", timezone: "America/Sao_Paulo" };

export function BusinessSettings() {
  const t = useTranslations("Settings.business");
  const { canEditSettings, profileLoading } = useAuth();
  const config = useBusinessConfig();
  const [form, setForm] = useState<Form>(empty);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch("/api/business-settings");
      if (!response.ok) throw new Error("load failed");
      const { settings } = await response.json();
      if (settings) setForm({
        segment: settings.segment ?? "",
        legal_name: settings.legal_name ?? "",
        tax_id: settings.tax_id ?? "",
        description: settings.description ?? "",
        phone: settings.phone ?? "",
        email: settings.email ?? "",
        address: settings.address ?? "",
        timezone: settings.timezone ?? "",
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/business-settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error("save failed");
      if (!await config.reload()) throw new Error("reload failed");
      toast.success(t("saved"));
    } catch {
      toast.error(t("saveError"));
    } finally {
      setSaving(false);
    }
  }
  const disabled = !canEditSettings || profileLoading || saving;
  const update = (key: keyof Form, value: string) => setForm((previous) => ({ ...previous, [key]: value }));
  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t("title")} description={t("description")} />
      <Card><CardContent className="pt-6">
        {loading ? <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label={t("saving")} /> : failed ? (
          <div role="alert" className="space-y-3 text-sm text-muted-foreground">
            <p>{t("loadError")}</p><Button variant="outline" onClick={() => void load()}>{t("retry")}</Button>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-5">
            <div className="grid gap-2">
              <Label htmlFor="business-segment">{t("segment")}</Label>
              <select id="business-segment" required value={form.segment} disabled={disabled} onChange={(event) => update("segment", event.target.value)} className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
                <option value="">{t("selectSegment")}</option>
                {segments.map((segment) => <option key={segment} value={segment}>{t(segment)}</option>)}
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {(["legal_name", "tax_id", "phone", "email", "timezone"] as const).map((key) => (
                <div key={key} className="grid gap-2">
                  <Label htmlFor={`business-${key}`}>{t(key)}</Label>
                  <Input id={`business-${key}`} type={key === "email" ? "email" : "text"} value={form[key]} disabled={disabled} required={key === "timezone"} maxLength={{ legal_name: 160, tax_id: 32, phone: 40, email: 254, timezone: 100 }[key]} onChange={(event) => update(key, event.target.value)} />
                </div>
              ))}
            </div>
            <div className="grid gap-2"><Label htmlFor="business-address">{t("address")}</Label><Input id="business-address" maxLength={500} value={form.address} disabled={disabled} onChange={(event) => update("address", event.target.value)} /></div>
            <div className="grid gap-2"><Label htmlFor="business-description">{t("descriptionField")}</Label><Textarea id="business-description" maxLength={2000} value={form.description} disabled={disabled} onChange={(event) => update("description", event.target.value)} /></div>
            {!canEditSettings && !profileLoading && <p className="text-xs text-muted-foreground">{t("adminOnly")}</p>}
            {canEditSettings && <Button type="submit" disabled={disabled || !form.segment}>{saving && <Loader2 className="size-4 animate-spin" />}{saving ? t("saving") : t("save")}</Button>}
          </form>
        )}
      </CardContent></Card>
    </section>
  );
}
