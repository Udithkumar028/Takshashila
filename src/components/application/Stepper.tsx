import { Check } from "lucide-react";

export type StepState = "not_started" | "in_progress" | "done" | "needs_correction";

export type StepItem = { key: string; label: string; state: StepState };

export function Stepper({
  steps,
  activeStep,
  onStepSelect,
}: {
  steps: StepItem[];
  activeStep: string;
  onStepSelect: (key: string) => void;
}) {
  const stateLabel: Record<StepState, string> = {
    not_started: "Not started",
    in_progress: "In progress",
    done: "Done",
    needs_correction: "Needs correction",
  };
  return (
    <nav aria-label="Application steps" className="overflow-x-auto">
      <ol className="flex min-w-max gap-2 pb-2 sm:min-w-0 sm:gap-0">
        {steps.map((step, index) => (
          <li key={step.key} className="flex flex-1 items-center">
            <button
              type="button"
              onClick={() => onStepSelect(step.key)}
              aria-current={activeStep === step.key ? "step" : undefined}
              className="flex min-h-14 items-center gap-3 rounded-xl px-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:flex-1"
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${
                step.state === "done" ? "bg-emerald-600 text-white"
                  : step.state === "needs_correction" ? "bg-red-600 text-white"
                    : activeStep === step.key ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
              }`}>
                {step.state === "done" ? <Check aria-hidden="true" className="size-4" /> : index + 1}
              </span>
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold">{step.label}</span>
                <span className="text-xs text-muted-foreground">{stateLabel[step.state]}</span>
              </span>
            </button>
            {index < steps.length - 1 && <span aria-hidden="true" className="mx-1 hidden h-px flex-1 bg-border sm:block" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}
