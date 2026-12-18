import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";

interface SecuritySettingsProps {
  twoFactorEnabled: boolean;
}

/**
 * The signed-in user's real two-step status. Turning it on or off, and
 * signing out other devices, live under Settings → Security.
 */
export default function SecuritySettings({
  twoFactorEnabled,
}: SecuritySettingsProps) {
  const { t } = useLanguage();

  return (
    <Card className="rounded-xl border shadow-sm">
      <CardHeader>
        <CardTitle>{t("Security Settings")}</CardTitle>
        <CardDescription>
          {t("Manage your password and security preferences")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-4 p-4 border rounded-lg">
          <div className="space-y-0.5">
            <Label>{t("Two-Factor Authentication")}</Label>
            <p className="text-sm text-muted-foreground">
              {t("Add an extra layer of security to your account")}
            </p>
            <Badge
              variant={twoFactorEnabled ? "default" : "secondary"}
              className="mt-2"
            >
              {twoFactorEnabled ? t("Enabled") : t("Disabled")}
            </Badge>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/settings">{t("Manage")}</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
