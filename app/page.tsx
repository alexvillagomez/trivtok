import App from "@/components/App";

// Everything is client-driven: cards come one at a time from next_question()
// through server actions, so the page itself loads no data.
export default function Page() {
  return <App />;
}
