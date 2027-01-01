import Link from "next/link";
import { ArrowRight } from "lucide-react";
import HomeTeamCarousel from "./HomeTeamCarousel";

export type HomeTeamMember = {
    name: string;
    role: string;
    image: string;
};

export default function HomeTeam({ members }: { members: HomeTeamMember[] }) {
    return (
        <section className="home-team" aria-labelledby="home-team-heading">
            <div className="home-team-inner">
<<<<<<< HEAD
                <div className="home-team-head">
                    <p className="eyebrow !text-left">Team / 02</p>
=======
                <div className="home-team-head" data-reveal>
>>>>>>> 9d9e84a (Refresh homepage and sign-in experience)
                    <div className="home-team-head-row">
                        <div>
                            <h2 id="home-team-heading" className="home-team-title">Core team</h2>
                            <p className="home-team-lead">The people running ReLU&apos;s workshops, sessions, and club operations.</p>
                        </div>
                        <Link href="/about" className="home-team-link">
                            <span>Check the entire team</span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                    </div>
                </div>

                {members.length > 0 ? <HomeTeamCarousel members={members} /> : (
                    <p className="home-team-empty">Team details are being updated.</p>
                )}
            </div>
        </section>
    );
}