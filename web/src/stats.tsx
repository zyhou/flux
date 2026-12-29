import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ContributionCalendar } from "./contribution-calendar";
import { PageHeader } from "./page-header";
import { statsQueries } from "./queries";
import { buildCalendar } from "./stats-model";

export function StatsPage() {
  const stats = useQuery(statsQueries.reads());
  const reads = useMemo(() => (stats.data?.reads ?? []).map((t) => Date.parse(t)), [stats.data]);
  const [today] = useState(() => new Date());
  const current = today.getFullYear();
  const [year, setYear] = useState(current);
  const first = reads[0] === undefined ? current : Math.min(current, new Date(reads[0]).getFullYear());
  const years = Array.from({ length: current - first + 1 }, (_, i) => current - i);
  const calendar = useMemo(() => buildCalendar(reads, year, today), [reads, year, today]);
  const figures = [
    { value: calendar.activeDays, label: "days with reading" },
    { value: calendar.streak, label: year === current ? "days in a row right now" : "days in a row at best" },
    { value: calendar.record, label: "record in one day" },
  ];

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
            <>
              <dl className="flex flex-wrap gap-x-14 gap-y-4 py-4">
                {figures.map((f) => (
                  <div key={f.label} className="flex flex-col-reverse">
                    <dt className="text-muted-foreground">{f.label}</dt>
                    <dd className="text-4xl font-medium tracking-tight">{f.value}</dd>
                  </div>
                ))}
              </dl>
              <h2 className="mb-2">
                {calendar.total.toLocaleString("en-US")} {calendar.total === 1 ? "article" : "articles"} read in {year}
              </h2>
              <div className="flex items-start gap-5 max-md:flex-col">
                <Card className="w-full min-w-0 flex-1">
                  <CardContent>
                    <ContributionCalendar key={year} calendar={calendar} />
                  </CardContent>
                </Card>
                <fieldset className="flex flex-col gap-1 max-md:flex-row">
                  <legend className="sr-only">Year</legend>
                  {years.map((y) => (
                    <Button
                      key={y}
                      variant={y === year ? "default" : "ghost"}
                      className="w-18 justify-start"
                      aria-pressed={y === year}
                      onClick={() => setYear(y)}
                    >
                      {y}
                    </Button>
                  ))}
                </fieldset>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
