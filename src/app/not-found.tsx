import type { Metadata } from "next";
import NotFoundLife from "@/components/NotFoundLife";

export const metadata: Metadata = {
    title: "404 — Page Not Found",
};

export default function NotFound() {
    return <NotFoundLife />;
}
