import type { EChartsOption } from "echarts";
import ChartFrame from "./ChartFrame";
import { ArrowUpRight } from "lucide-react";

const allocations = [
  { name: "Needs", percent: 55, amount: "৳28,600", color: "#c9f56a" },
  { name: "Lifestyle", percent: 25, amount: "৳13,000", color: "#79a995" },
  { name: "Savings", percent: 15, amount: "৳7,800", color: "#6885a2" },
  { name: "Buffer", percent: 5, amount: "৳2,600", color: "#b68cce" },
];

const option: EChartsOption = {
  animationDuration: 650,
  tooltip: {
    trigger: "item",
    backgroundColor: "#13271e",
    borderColor: "#294637",
    textStyle: { color: "#edf5ee" },
    formatter: (params: unknown) => {
      const rows = Array.isArray(params) ? params : [params];
      const item = rows[0] as { name?: unknown; value?: unknown } | undefined;
      return String(item?.name ?? "") + ": " + Number(item?.value ?? 0) + "%";
    },
  },
  series: [
    {
      type: "pie",
      radius: ["68%", "88%"],
      center: ["50%", "50%"],
      avoidLabelOverlap: true,
      label: { show: false },
      itemStyle: { borderColor: "#102119", borderWidth: 4, borderRadius: 5 },
      data: allocations.map((item) => ({
        name: item.name,
        value: item.percent,
        itemStyle: { color: item.color },
      })),
    },
  ],
};

export default function AllocationCard() {
  return (
    <section className="panel allocation-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">INCOME PLAN</p>
          <h2>Monthly allocation</h2>
        </div>
        <button className="icon-button subtle" type="button" aria-label="Allocation details">
          <ArrowUpRight size={16} />
        </button>
      </div>
      <div className="allocation-content">
        <div className="donut-wrap">
          <ChartFrame option={option} height={190} width="190px" ariaLabel="Monthly income allocation chart" />
          <div className="donut-center">
            <span>PLANNED</span>
            <strong>100%</strong>
          </div>
        </div>
        <div className="allocation-list">
          {allocations.map((item) => (
            <div className="allocation-row" key={item.name}>
              <span className="allocation-name">
                <i style={{ background: item.color }} />
                {item.name}
              </span>
              <span className="allocation-value">{item.percent}%</span>
              <strong>{item.amount}</strong>
            </div>
          ))}
        </div>
      </div>
      <p className="demo-footnote">Illustrative plan only. Allocation rules are not saved yet.</p>
    </section>
  );
}
