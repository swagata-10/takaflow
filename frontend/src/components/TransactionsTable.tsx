import { ArrowDownLeft, ArrowUpRight, Plus, Search } from "lucide-react";
import type { Transaction } from "../data/demo";
import { formatMoney } from "../lib/money";

type Props = {
  transactions: Transaction[];
  onAdd: () => void;
  showSearch?: boolean;
  search: string;
  onSearchChange: (value: string) => void;
};

export default function TransactionsTable({
  transactions,
  onAdd,
  showSearch = false,
  search,
  onSearchChange,
}: Props) {
  return (
    <section className="panel transactions-panel">
      <div className="panel-heading transactions-heading">
        <div>
          <p className="eyebrow">ACTIVITY</p>
          <h2>Recent transactions</h2>
        </div>
        <div className="transaction-actions">
          {showSearch && (
            <label className="table-search">
              <Search size={15} />
              <input
                aria-label="Search transactions"
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search activity"
                value={search}
              />
            </label>
          )}
          <button className="secondary-button" onClick={onAdd} type="button">
            <Plus size={15} /> Add transaction
          </button>
        </div>
      </div>
      {transactions.length === 0 ? (
        <div className="empty-state">No transactions match this search.</div>
      ) : (
        <div className="table-scroll">
          <table className="transaction-table">
            <thead>
              <tr>
                <th>TRANSACTION</th>
                <th>CATEGORY</th>
                <th>DATE</th>
                <th className="amount-heading">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => {
                const isIncome = transaction.direction === "income";
                return (
                  <tr key={transaction.id}>
                    <td>
                      <div className="transaction-title-cell">
                        <span className={isIncome ? "transaction-icon income" : "transaction-icon expense"}>
                          {isIncome ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </span>
                        <strong>{transaction.title}</strong>
                      </div>
                    </td>
                    <td><span className="category-pill">{transaction.category}</span></td>
                    <td className="date-cell">{transaction.dateLabel}</td>
                    <td className={isIncome ? "amount-cell income-text" : "amount-cell"}>
                      {isIncome ? "+" : "−"}{formatMoney(transaction.amountPoisha)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="table-footer">
        <span>{transactions.length} {transactions.length === 1 ? "entry" : "entries"} shown</span>
        <span>Sample workspace</span>
      </div>
    </section>
  );
}
