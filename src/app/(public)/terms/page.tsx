import LegalDocument from "@/components/legal/LegalDocument";

export default function TermsPage() {
    return (
        <LegalDocument
            title="Terms of Service"
            sections={[
                {
                    id: "acceptance-of-terms",
                    title: "Acceptance of Terms",
                    content: (
                        <p>
                            By accessing or using the ReLU Club platform, you verify that you are a current student of Amrita Vishwa Vidyapeetham and agree to be bound by these Terms of Service. If you do not agree, strictly do not use this platform.
                        </p>
                    ),
                },
                {
                    id: "code-of-conduct",
                    title: "Code of Conduct",
                    content: (
                        <>
                            <p>As a member of this academic community, you agree to:</p>
                            <ul>
                                <li>Provide accurate and truthful information during registration.</li>
                                <li>Maintain the dignity and reputation of the club and the university.</li>
                                <li>Not engage in any form of harassment, hate speech, or disruptive behavior on our platforms (including feedback forms).</li>
                                <li>Not attempt to hack, scrape, or disrupt the technical infrastructure of this website.</li>
                            </ul>
                        </>
                    ),
                },
                {
                    id: "event-participation",
                    title: "Event Participation",
                    content: (
                        <>
                            <p><strong>Registration:</strong> Registering for an event is a commitment to attend. Repeated &quot;No-Shows&quot; without prior cancellation may result in being blacklisted from future high-demand workshops.</p>
                            <p><strong>Teams:</strong> When registering as a team, the Team Leader is responsible for the consent and accuracy of all team members&apos; details.</p>
                        </>
                    ),
                },
                {
                    id: "account-termination",
                    title: "Account Termination",
                    content: (
                        <>
                            <p>We reserve the right to suspend or terminate your account if you violate these Terms, specifically:</p>
                            <ul>
                                <li>Using false identity information.</li>
                                <li>Attempting to bypass security controls (e.g., SQL injection, XSS).</li>
                                <li>Violating university disciplinary policies.</li>
                            </ul>
                        </>
                    ),
                },
                {
                    id: "intellectual-property",
                    title: "Intellectual Property",
                    content: (
                        <p>
                            The content, logo, and code of the ReLU platform are the intellectual property of the ReLU Tech Team. You may not copy, reproduce, or distribute our assets without explicit permission.
                        </p>
                    ),
                },
                {
                    id: "limitation-of-liability",
                    title: "Limitation of Liability",
                    content: (
                        <p>
                            This platform is provided &quot;as is.&quot; While we strive for perfection, we are not liable for any data loss, service interruption, or errors in event details. Always check official university channels for critical announcements.
                        </p>
                    ),
                },
                {
                    id: "changes-to-terms",
                    title: "Changes to Terms",
                    content: (
                        <p>
                            We may update these terms periodically to reflect changes in our operations or university policies. Continued use of the platform after updates constitutes acceptance of the new terms.
                        </p>
                    ),
                },
            ]}
        />
    );
}
