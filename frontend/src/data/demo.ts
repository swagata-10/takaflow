export type TransactionDirection = "income" | "expense";

export type Transaction = {
  id: string;
  title: string;
  category: string;
  dateLabel: string;
  amountPoisha: number;
  direction: TransactionDirection;
};

export const demoTransactions: Transaction[] = [
  { id: "t1", title: "Monthly salary", category: "Income", dateLabel: "Today", amountPoisha: 5200000, direction: "income" },
  { id: "t2", title: "Grocery run", category: "Food & groceries", dateLabel: "Today", amountPoisha: 684500, direction: "expense" },
  { id: "t3", title: "Internet bill", category: "Bills & utilities", dateLabel: "Yesterday", amountPoisha: 120000, direction: "expense" },
  { id: "t4", title: "Coffee with friends", category: "Food & dining", dateLabel: "Dec 28", amountPoisha: 42000, direction: "expense" },
  { id: "t5", title: "Freelance project", category: "Side income", dateLabel: "Dec 27", amountPoisha: 850000, direction: "income" },
];

export const cashFlowByPeriod = {
  Week: {
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    income: [1200, 0, 0, 850, 0, 0, 5200],
    expenses: [280, 420, 160, 310, 540, 650, 805],
  },
  Month: {
    labels: ["1", "5", "9", "13", "17", "21", "25", "31"],
    income: [12000, 12000, 17000, 17000, 24000, 31000, 39000, 52000],
    expenses: [1800, 4200, 5800, 7600, 9800, 15200, 23800, 31760],
  },
  Year: {
    labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    income: [42000, 45000, 46000, 44000, 48000, 47000, 49000, 50000, 48000, 51000, 52000, 52000],
    expenses: [27000, 29000, 31000, 28500, 30000, 31500, 32500, 30000, 33500, 31800, 32900, 31760],
  },
} as const;
