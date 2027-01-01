import Image from "next/image";
import type { ReactNode } from "react";
import AuthVisualShader from "./AuthVisualShader";

type AuthSplitLayoutProps = {
    title: string;
    lead: string;
    image: string;
    fullBleed?: boolean;
    children: ReactNode;
};

export default function AuthSplitLayout({ title, lead, image, fullBleed, children }: AuthSplitLayoutProps) {
    const visual = (
        <>
                <Image
                    src={image}
                    alt=""
                    fill
                    priority
                    unoptimized
                    sizes={fullBleed ? "100vw" : "(max-width: 1023px) 100vw, 60vw"}
                    className="auth-visual-img"
                />
                <AuthVisualShader />
                <div className="auth-visual-overlay" />
        </>
    );
    return (
        <div className={fullBleed ? "auth-split auth-full-bleed" : "auth-split"}>
            {fullBleed && (
                <div className="auth-art-backdrop" aria-hidden="true">
                    {visual}
                </div>
            )}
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
                {!fullBleed && visual}
            </div>
        </div>
    );
}
