import LandingPage from "@/components/landing/landing-page";
import { getSession } from "@/lib/session";

export const metadata = {
  title: "FlowOps - Tahu pesanan yang bermasalah sebelum terlambat",
  description:
    "Ruang kerja operasional untuk mendeteksi pesanan bermasalah, membagi tugas Owner dan Operator, serta memantau penyelesaian tepat waktu.",
};

export default async function HomePage() {
  const session = await getSession();
  const isAuthenticated = session.status === "authenticated";

  return <LandingPage isAuthenticated={isAuthenticated} />;
}
