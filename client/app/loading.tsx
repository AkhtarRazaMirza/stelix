import { LoadingState } from "@/components/ui/loading-state";

export default function AppLoading() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <LoadingState variant="dashboard" label="Loading Stelix..." />
    </div>
  );
}
