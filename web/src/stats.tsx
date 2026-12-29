import { useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, ChevronsRightIcon, CircleMinusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "./page-header";
import { statsQueries } from "./queries";
import { StatsChart } from "./stats-chart";
import { buildModel } from "./stats-model";

export function StatsPage() {
  const stats = useQuery(statsQueries.reads());
  const reads = useMemo(() => (stats.data?.reads ?? []).map((t) => Date.parse(t)), [stats.data]);
  const [current] = useState(() => new Date().getFullYear());
  const first = reads[0] === undefined ? current : Math.min(current, new Date(reads[0]).getFullYear());
  const [year, setYear] = useState<number | null>(current);
  const model = useMemo(() => buildModel(reads, year, first, current), [reads, year, first, current]);
  const period = year === null ? "All years" : String(year);

  return (
    <>
      <PageHeader title="Articles read" />
      <div className="flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1100px] p-3">
          {stats.error && (
            <p className="text-destructive" role="alert">
              {stats.error.message}
            </p>
          )}
          {stats.isPending ? (
            <p className="p-10 text-center text-muted-foreground">Loading…</p>
          ) : (
            <Card>
              <CardContent>
                <div className="flex items-center justify-between px-1.5 pb-3">
                  <output className="text-[32px] font-semibold" aria-label="Total articles read">
                    {model.total}
                  </output>
                  <div className="flex items-center gap-2">
                    <strong className="mr-2 text-xl font-semibold">{period}</strong>
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label="Previous year"
                      title="Previous year"
                      disabled={year === null || year <= first}
                      onClick={() => year !== null && setYear(year - 1)}
                    >
                      <ChevronLeftIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label="Next year"
                      title="Next year"
                      disabled={year === null || year >= current}
                      onClick={() => year !== null && setYear(year + 1)}
                    >
                      <ChevronRightIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      className="aria-pressed:bg-muted"
                      aria-label="All years"
                      title="All years"
                      aria-pressed={year === null}
                      onClick={() => setYear(null)}
                    >
                      <CircleMinusIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label="Current year"
                      title="Current year"
                      onClick={() => setYear(current)}
                    >
                      <ChevronsRightIcon />
                    </Button>
                  </div>
                </div>
                <StatsChart model={model} label={`${model.total} articles read, ${period}`} />
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
