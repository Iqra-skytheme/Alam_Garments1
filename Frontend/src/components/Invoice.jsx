import { invoice, money, displayRow, emptyText } from "../services/invoice";

export default function Invoice({ report }) {
  const m = invoice(report);
  return (
    <article className="ag-panel ag-report">
      <header>
        <div className="inv-business">
          {m.logo ? <img src={m.logo} alt="" /> : <span>AG</span>}
          <div>
            <h2>{m.brand}</h2>
            {m.contacts.map((v, i) => (
              <small key={i}>{v}</small>
            ))}
          </div>
        </div>
        <div className="inv-title">
          <h3>{m.title}</h3>
          <b>REF &nbsp; / &nbsp; {m.ref}</b>
        </div>
      </header>
      <section className="inv-info">
        <div>
          <b>{m.label}</b>
          <h4>{m.name}</h4>
          {m.details.map((v, i) => (
            <small key={i}>{v}</small>
          ))}
        </div>
        <div className="inv-meta">
          <div>
            <small>Issued</small>
            {m.issued}
          </div>
          <div>
            <small>Period</small>
            {m.period}
          </div>
          <div>
            <small>Currency</small>
            {m.currency}
          </div>
        </div>
      </section>
      <div className="ag-scroll">
        <table>
          <thead>
            <tr>
              {m.columns.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.rows.map((row, i) => (
              <tr key={report.rows[i]._id}>
                {displayRow(m, row).map((v, j) => (
                  <td key={j} data-label={m.columns[j]}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!m.rows.length && <p>{emptyText}</p>}
      </div>
      <footer>
        <div className="inv-guide">
          <b>Balance guide</b>
          <small>{m.note}</small>
          <small>Authorized signature</small>
        </div>
        <div className="inv-totals">
          {m.totals.map(([label, value], i) => (
            <div key={label}>
              <span>{label}</span>
              <strong>
                {i === m.totals.length - 1 ? m.currency + " " : ""}
                {money(value)}
              </strong>
            </div>
          ))}
        </div>
      </footer>
    </article>
  );
}
