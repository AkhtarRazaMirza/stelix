import { Card } from "./card";

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
}

export function StatCard({
  title,
  value,
  description,
}: StatCardProps) {
  return (
    <Card className="p-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {title}
        </p>

        <h3 className="text-4xl font-bold text-foreground">
          {value}
        </h3>

        {description && (
          <p className="text-xs text-muted-foreground">
            {description}
          </p>
        )}
      </div>
    </Card>
  );
}