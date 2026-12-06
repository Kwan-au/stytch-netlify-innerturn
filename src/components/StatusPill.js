import { STATUS_LABEL } from "../../lib/transitions.js";

export default function StatusPill({ status }) {
  return <span className={`pill pill-${status}`}>{STATUS_LABEL[status] || status}</span>;
}
