"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Leaf } from "lucide-react";
import { toast } from "sonner";
import { signIn } from "@/lib/auth-client";
import { useCartStore } from "@/stores/cart-store";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirect") || "/";
  const { mergeGuestCart } = useCartStore();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) {
        toast.error(error.message ?? "Invalid email or password.");
        return;
      }
      await mergeGuestCart();
      toast.success("Welcome back to GreenNest!");
      router.push(redirectTo);
      router.refresh();
    } catch {
      toast.error("Unable to sign in right now.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    await signIn.social({
      provider: "google",
      callbackURL: redirectTo,
    });
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-12">
      <Card className="w-full p-7">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-forest">
            <Leaf className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-ink">
            Sign in to your account
          </h1>
          <p className="mt-1 text-sm text-muted">
            Manage your plants, saved Bangladesh addresses, and orders.
          </p>
        </div>

        <form onSubmit={handleEmailLogin} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium">
              Email Address
            </label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
              Password
            </label>
            <Input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-border" />
          <span>or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={handleGoogleLogin}
        >
          Continue with Google
        </Button>

        <p className="mt-6 text-center text-sm text-muted">
          New to GreenNest?{" "}
          <Link href="/register" className="font-semibold text-forest hover:underline">
            Create a customer account
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-sm text-muted">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
