import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReportDialog } from "./report-dialog";

/** What is logged, and the way to tell about a problem. */
export function ProblemsCard() {
  const t = useTranslations("problems");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">{t("hintCard")}</p>
        <ReportDialog className="w-full" />
      </CardContent>
    </Card>
  );
}
