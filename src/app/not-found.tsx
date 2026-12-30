import type { Metadata } from "next";
import NotFoundLife from "@/components/NotFoundLife";
import { appMetadata } from "@/lib/seo";

export const metadata: Metadata = appMetadata('/404');

export default function NotFound() {
    return <NotFoundLife />;
}
