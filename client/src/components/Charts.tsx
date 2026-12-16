import { formatLocation, type Analysis } from '@workbench/shared';
import { useMemo, useRef, useState } from 'react';
import {
  findCharts,
  formatNumber,
  formatShort,
  type Chart,
  type DocumentChart,
  type PeriodChart,
  type Point,
} from '../charts';
import { describeOcr, type Source } from '../results';
import { useSeen } from '../useSeen';

interface Props {
  analysis: Analysis;
  onShowSource: (source: Source) => void;
}

/** Shows nothing when there are no amounts worth drawing. */
export function Charts({ analysis, onShowSource }: Props) {
  const { charts, omitted } = useMemo(() => findCharts(analysis), [analysis]);
  const [section, seen] = useSeen<HTMLElement>();
  if (charts.length === 0) return null;

  const showSource = ({ fact, filename, ocrConfidence }: Point) =>
    onShowSource({ filename, ocrConfidence, citation: fact });
  return (
    <section
      ref={section}
      className={seen ? 'panel charts-panel seen' : 'panel charts-panel'}
      aria-labelledby="charts-heading"
    >
      <h3 id="charts-heading">Charts</h3>
      <p className="hint">
        Drawn from the extracted facts below, not by the AI. Choose a bar to see its source.
      </p>
      <div className="charts">
        {charts.map((chart) => (
          <figure key={chart.key} aria-label={chart.title} className={`chart-${chart.kind}`}>
            <h4>{chart.title}</h4>
            {chart.kind === 'periods' ? (
              <Columns chart={chart} onSelect={showSource} />
            ) : (
              <Bars chart={chart} onSelect={showSource} />
            )}
            <Unverified chart={chart} />
          </figure>
        ))}
      </div>
      {omitted > 0 && (
        <p className="hint">
          {omitted} more {omitted === 1 ? 'chart is' : 'charts are'} not shown. Their values are in
          the table below.
        </p>
      )}
    </section>
  );
}

function Unverified({ chart: { unverified } }: { chart: Chart }) {
  if (unverified === 0) return null;
  return (
    <p className="chart-note">
      {unverified === 1
        ? '1 value is not drawn because it could not be verified.'
        : `${unverified} values are not drawn because they could not be verified.`}
    </p>
  );
}

const percentOf = (amount: number, max: number) => `${(amount / max) * 100}%`;

function Bars({ chart, onSelect }: { chart: DocumentChart; onSelect: (point: Point) => void }) {
  return (
    <>
      {chart.difference && <p className="hint">{chart.difference}</p>}
      <ul className="bars">
        {chart.points.map((point, index) => {
          const { amount, fact, filename, ocrConfidence } = point;
          return (
            <li key={index}>
              <button type="button" onClick={() => onSelect(point)}>
                <span className="bar-name">
                  {filename}
                  <span className="location">{formatLocation(fact.location)}</span>
                  {ocrConfidence !== null && (
                    <span className="ocr-note">{describeOcr(ocrConfidence)}</span>
                  )}
                </span>
                <span className="bar-track">
                  <span className="bar" style={{ width: percentOf(amount, chart.max) }} />
                  <span className="bar-value">{formatNumber(amount)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Columns({ chart, onSelect }: { chart: PeriodChart; onSelect: (point: Point) => void }) {
  const { slots, max, ticks, filename, ocrConfidence } = chart;
  const frame = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<{ index: number; left: number } | null>(null);

  const amounts = slots.flatMap(({ point }) => (point ? [point.amount] : []));
  const highest = Math.max(...amounts);
  const lowest = Math.min(...amounts);
  // With more columns, only the two that people look for get a number, and with
  // many there is no room. Every value is also in the tooltip and the table.
  const isLabelled = (amount: number) =>
    slots.length <= 6 ||
    (slots.length <= 12 && highest !== lowest && (amount === highest || amount === lowest));

  function show(index: number, column: HTMLElement) {
    const outer = frame.current?.getBoundingClientRect();
    if (!outer) return;
    const inner = column.getBoundingClientRect();
    const middle = inner.left + inner.width / 2 - outer.left;
    const margin = Math.min(90, outer.width / 2);
    setTooltip({ index, left: Math.min(Math.max(middle, margin), outer.width - margin) });
  }

  const active = tooltip ? slots[tooltip.index] : undefined;
  return (
    <>
      <p className="hint">
        {filename}
        {ocrConfidence !== null && <span className="ocr-note">{describeOcr(ocrConfidence)}</span>}
      </p>
      {slots.length > 8 && <p className="hint scroll-hint">Scroll the chart sideways to see it all.</p>}
      <div className="columns-frame" ref={frame}>
        <div className="y-axis" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: percentOf(tick, max) }}>
              {formatShort(tick)}
            </span>
          ))}
        </div>
        <div className="columns-scroll" onScroll={() => setTooltip(null)}>
          <div className={slots.length > 6 ? 'columns many' : 'columns'}>
            <div className="gridlines" aria-hidden="true">
              {ticks.map((tick) => (
                <span key={tick} style={{ bottom: percentOf(tick, max) }} />
              ))}
            </div>
            <ul>
              {slots.map(({ name, tick, year, point }, index) => (
                <li key={name}>
                  {point && isLabelled(point.amount) && (
                    <span className="cap-space" aria-hidden="true">
                      <span className="cap" style={{ bottom: percentOf(point.amount, max) }}>
                        {formatShort(point.amount)}
                      </span>
                    </span>
                  )}
                  {point ? (
                    <button
                      type="button"
                      aria-label={`${name}: ${formatNumber(point.amount)}. Show source`}
                      onClick={() => onSelect(point)}
                      onPointerEnter={(event) => show(index, event.currentTarget)}
                      onPointerLeave={() => setTooltip(null)}
                      onFocus={(event) => show(index, event.currentTarget)}
                      onBlur={() => setTooltip(null)}
                    >
                      <span className="bar" style={{ height: percentOf(point.amount, max) }} />
                    </button>
                  ) : (
                    <span className="gap" role="img" aria-label={`${name}: no value`}>
                      –
                    </span>
                  )}
                  <span className="x-tick" aria-hidden="true">
                    {tick}
                    {year && <span>{year}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {tooltip && active?.point && (
          <div className="tooltip" aria-hidden="true" style={{ left: tooltip.left }}>
            <strong>{formatNumber(active.point.amount)}</strong>
            <span>
              {active.name}, {formatLocation(active.point.fact.location)}
            </span>
          </div>
        )}
      </div>
      {slots.some(({ point }) => !point) && (
        <p className="chart-note">A dash marks a period without a verified value.</p>
      )}
    </>
  );
}
