import { TopNav } from "@/components/top-nav";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <TopNav />
      <main className="flex-1 bg-neutral-950">{children}</main>
    </>
  );
}
