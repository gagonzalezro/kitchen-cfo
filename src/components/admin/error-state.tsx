"use client";

import { AlertCircle } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type ErrorStateProps = {
  title: string;
  description: string;
  dataSaved: boolean | "unknown";
  action?: {
    label: string;
    onClick: () => void;
  };
};

function dataSavedCopy(dataSaved: ErrorStateProps["dataSaved"]) {
  if (dataSaved === true) return "Your data was saved.";
  if (dataSaved === false) return "Your data was not saved.";
  return "It is not known whether your data was saved.";
}

export function ErrorState({
  title,
  description,
  dataSaved,
  action,
}: ErrorStateProps) {
  return (
    <Alert
      variant="destructive"
      className="rounded-[1.35rem] border-destructive/35 bg-destructive/6 shadow-none"
    >
      <AlertCircle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="gap-3">
        <p>{description}</p>
        <p>{dataSavedCopy(dataSaved)}</p>
        {action ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1"
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
