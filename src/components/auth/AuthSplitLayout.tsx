import Image from "next/image";
import type { ReactNode } from "react";
import AuthVisualShader from "./AuthVisualShader";

interface AuthSplitLayoutProps {
    title: string;
    lead: string;
    image: string;
    children: ReactNode;
}

export default function AuthSplitLayout({ title, lead, image, children }: AuthSplitLayoutProps) {
    return (
        <div className="auth-split">
            <div className="auth-panel">
                <div className="auth-frame">
                    <div className="auth-intro">
                        <h1 className="auth-title">{title}</h1>
                        <p className="auth-lead">{lead}</p>
                    </div>

                    {children}
                </div>
            </div>

            <div className="auth-visual order-first lg:order-last" aria-hidden="true">
                <Image
                    src={image}
                    alt=""
                    fill
                    priority
                    unoptimized
                    sizes="(max-width: 1023px) 100vw, 60vw"
                    className="auth-visual-img"
                />
                <AuthVisualShader />
                <div className="auth-visual-overlay" />
            </div>
        </div>
    );
}
