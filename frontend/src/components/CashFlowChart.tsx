import type { EChartsOption } from "echarts";
import ChartFrame from "./ChartFrame";
import { cashFlowByPeriod } from "../data/demo";

type Period = keyof typeof cashFlowByPeriod;

type Props = {
  period: Period;
  onPeriodChange: (period: Period) => void;
};

export default function CashFlowChart({ period, onPeriodChange }: Props) {
  const data = cashFlowByPeriod[period];
  const option: EChartsOption = {
    animationDuration: 650,
    color: ["#c9f56a", "#79a995"],
    tooltip: {
      trigger: "axis",
      backgroundColor: "#13271e",
      borderColor: "#294637",
      textStyle: { color: "#edf5ee" },
      valueFormatter: (value: unknown) => {
        const numericValue = Array.isArray(value) ? Number(value[0]) : Number(value ?? 0);
        return "৳" + numericValue.toLocaleString("en-BD");
      },
    },
    legend: {
      bottom: 0,
      left: 0,
      itemWidth: 8,
      itemHeight: 8,
      textStyle: { color: "#91a69a", fontSize: 11 },
    },
    grid: { left: 8, right: 8, top: 22, bottom: 48, containLabel: true },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: [...data.labels],
      axisLine: { lineStyle: { color: "#263b30" } },
      axisTick: { show: false },
      axisLabel: { color: "#789084", fontSize: 10 },
    },
    yAxis: {
      type: "value",
      splitNumber: 3,
      axisLabel: {
        color: "#789084",
        fontSize: 10,
        formatter: (value: number) => value >= 1000 ? (value / 1000) + "k" : String(value),
      },
      splitLine: { lineStyle: { color: "#1b3025", type: "dashed" } },
    },
    series: [
      {
        name: "Income",
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 3, color: "#c9f56a" },
        areaStyle: { color: "rgba(201,245,106,0.08)" },
        data: [...data.income],
      },
      {
        name: "Expenses",
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: "#79a995" },
        areaStyle: { color: "rgba(121,169,149,0.04)" },
        data: [...data.expenses],
      },
    ],
  };

  return (
    <section className="panel chart-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">CASH FLOW</p>
          <h2>Income vs. expenses</h2>
        </div>
        <div className="period-switch" aria-label="Chart period">
          {(["Week", "Month", "Year"] as Period[]).map((item) => (
            <button
              className={period === item ? "period-button active" : "period-button"}
              key={item}
              onClick={() => onPeriodChange(item)}
              type="button"
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-legend-note">Sample cash flow · amounts in BDT</div>
      <ChartFrame option={option} height={272} ariaLabel="Income versus expenses chart" />
    </section>
  );
}
