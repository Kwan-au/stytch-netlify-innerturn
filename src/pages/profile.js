import { requirePage } from "../../lib/pageGuard.js";

export default function ProfileRedirect() {
  return null;
}

export async function getServerSideProps(ctx) {
  const result = await requirePage(ctx);
  if (result.redirect) return result;
  return { redirect: { destination: "/dashboard", permanent: false } };
}
