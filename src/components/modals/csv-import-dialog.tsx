"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import {
  Badge,
  Button,
  DialogModal,
  Label,
  Textarea,
} from "@/components/ui/primitives";
import {
  generateSampleMessCsv,
  parseMessCsv,
  type ParsedMessCsv,
} from "@/lib/csv-parser";
import { formatCurrency } from "@/lib/meal-math";
import type { CurrencySymbol } from "@/types/mess";

export function CsvImportDialog({
  open,
  onOpenChange,
  year,
  month,
  monthLabel,
  currency,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  month: number;
  monthLabel: string;
  currency: CurrencySymbol;
  onImport: (parsed: ParsedMessCsv) => Promise<void>;
}) {
  const [csvText, setCsvText] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseMessCsv(csvText, year, month);
  }, [csvText, month, year]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ""));
      setError(null);
    };
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    const sample = generateSampleMessCsv(year, month);
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `messledger-template-${year}-${String(month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadSampleInline = () => {
    setCsvText(generateSampleMessCsv(year, month));
    setError(null);
  };

  const handleConfirmImport = async () => {
    if (!parsed || parsed.members.length === 0) {
      setError("No valid member rows found in the CSV.");
      return;
    }
    setImporting(true);
    setError(null);
    try {
      await onImport(parsed);
      setCsvText("");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <DialogModal
      open={open}
      onOpenChange={onOpenChange}
      title={`Import Mess Spreadsheet (${monthLabel})`}
      description="Upload or paste your existing Person / L / D / 1..31 / Total Daily Cost / Deposits CSV sheet."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-950/60">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Upload className="h-4 w-4 text-indigo-500" />
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              aria-label="Upload CSV spreadsheet"
              className="text-xs file:mr-2.5 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-indigo-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleLoadSampleInline}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Load Sample
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleDownloadSample}
            >
              <Download className="h-3.5 w-3.5" />
              Template CSV
            </Button>
          </div>
        </div>

        <div>
          <Label htmlFor="csv-paste-area">Or Paste CSV Content</Label>
          <Textarea
            id="csv-paste-area"
            rows={5}
            placeholder="Person,L/D,1,2,3,...,31,Gas Bill,Khala Bill,1st Deposit,2nd Deposit..."
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="mt-1 font-mono text-xs"
          />
        </div>

        {parsed ? (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Import Preview
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="indigo">{parsed.members.length} members</Badge>
                <Badge tone="amber">
                  {parsed.bazarEntries.length} bazar days
                </Badge>
                <Badge tone="neutral">
                  {parsed.detectedDaysCount} day columns
                </Badge>
              </div>
            </div>

            {parsed.warnings.length > 0 ? (
              <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Validation Notes ({parsed.warnings.length})
                </div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {parsed.warnings.slice(0, 5).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {parsed.members.length > 0 ? (
              <div className="max-h-44 overflow-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                    <tr>
                      <th className="px-3 py-1.5">Member</th>
                      <th className="px-3 py-1.5 text-right">Meals</th>
                      <th className="px-3 py-1.5 text-right">Deposits</th>
                      <th className="px-3 py-1.5 text-right">Bills</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsed.members.map((m) => {
                      const depSum = m.deposits.reduce(
                        (s, d) => s + d.amount,
                        0,
                      );
                      return (
                        <tr key={m.displayName}>
                          <td className="px-3 py-1.5 font-medium">
                            {m.displayName}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            {m.totalMealsParsed}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            {formatCurrency(depSum, currency)}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            {formatCurrency(m.utilityShareInput, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={importing || !parsed || parsed.members.length === 0}
            onClick={() => void handleConfirmImport()}
          >
            {importing ? "Importing..." : `Import into ${monthLabel}`}
          </Button>
        </div>
      </div>
    </DialogModal>
  );
}
