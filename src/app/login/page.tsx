import LoginForm from "@/components/login";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const query = await searchParams;
  const requested = query.returnTo;
  const returnTo = typeof requested === "string" && (requested === "/app" || requested.startsWith("/app?")) ? requested : "/app";
  return <LoginForm returnTo={returnTo} />;
}
