"use client";

import { Coins } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsPanelHead } from "./settings-panel-head";

export function DealsSettings() {
  const t = useTranslations("Settings.deals");
  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t("title")} description={t("fixedCurrencyDescription")} />
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Coins className="size-4 text-primary" />{t("defaultCurrency")}</CardTitle></CardHeader>
        <CardContent className="text-sm text-foreground">BRL — R$</CardContent>
      </Card>
    </section>
  );
}
