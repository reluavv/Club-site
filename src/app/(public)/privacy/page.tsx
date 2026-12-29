import LegalDocument from "@/components/legal/LegalDocument";

export default function PrivacyPage() {
    return (
        <LegalDocument
            index="01"
            title="Privacy Policy"
            updated="December 2024"
            summary="What information ReLU Club collects, why we collect it, and the choices you have when using our platform."
            sections={[
                {
                    id: "introduction",
                    number: "01",
                    title: "Introduction",
                    content: (
                        <p>
                            Welcome to the ReLU Club platform (&quot;we,&quot; &quot;our,&quot; or &quot;us&quot;). We are committed to protecting your privacy and ensuring transparency about how we handle your data. This policy explains what information we collect from students of Amrita Vishwa Vidyapeetham and how we use it.
                        </p>
                    ),
                },
                {
                    id: "information-we-collect",
                    number: "02",
                    title: "Information We Collect",
                    content: (
                        <>
                            <p>We collect only the information necessary to identify you as a student and manage your participation in club activities:</p>
                            <ul>
                                <li><strong>Identity Data:</strong> Name, Roll Number, Class, Section.</li>
                                <li><strong>Contact Data:</strong> University Email Address (<code className="font-mono text-sm text-[var(--color-text)]">@av.students.amrita.edu</code>) and Mobile Number.</li>
                                <li><strong>Activity Data:</strong> Events you register for, your team memberships, and your attendance records.</li>
                                <li><strong>Technical Data:</strong> IP address, browser type, and device information used to access our platform (for security purposes).</li>
                            </ul>
                        </>
                    ),
                },
                {
                    id: "how-we-use-data",
                    number: "03",
                    title: "How We Use Your Data",
                    content: (
                        <ul>
                            <li>To verify your status as a current student of the university.</li>
                            <li>To facilitate event registrations and team formations.</li>
                            <li>To generate certificates of participation.</li>
                            <li>To communicate important updates regarding events you have joined.</li>
                            <li>To maintain the internal records of the club as required by the university administration.</li>
                        </ul>
                    ),
                },
                {
                    id: "data-sharing",
                    number: "04",
                    title: "Data Sharing & Disclosure",
                    content: (
                        <>
                            <p className="!text-[20px] !leading-[1.5] !text-[var(--color-text)]">
                                We <strong>never</strong> sell your personal data. We only share information in the following strict circumstances:
                            </p>
                            <ul>
                                <li><strong>University Administration:</strong> Attendance lists and participation records may be shared with faculty mentors or the college administration for academic credit or official record-keeping.</li>
                                <li><strong>Legal Requirements:</strong> If required by law or university disciplinary committees.</li>
                            </ul>
                        </>
                    ),
                },
                {
                    id: "data-security",
                    number: "05",
                    title: "Data Security",
                    content: (
                        <p>
                            We employ industry-standard security measures, including Firebase Authentication restrictions and Firestore security rules, to protect your data. Only authorized Core Committee members (Admins) have access to sensitive user data.
                        </p>
                    ),
                },
                {
                    id: "your-rights",
                    number: "06",
                    title: "Your Rights",
                    content: (
                        <p>
                            You have the right to request a copy of the data we hold about you or request corrections to your profile. You can update your profile details directly through the &quot;Profile&quot; section of the website.
                        </p>
                    ),
                },
                {
                    id: "hackopoly",
                    number: "07",
                    title: "Hackopoly editions",
                    content: <><p>Hackopoly uses your verified account to associate you with an edition team. When enabled, invitations can admit outside email addresses without granting admin access or eligibility for other ReLU events.</p><p>Invitations, rosters, statement choices, point transactions, judging and individual results are private to authorised participants and staff. Approved public recaps are separate. Non-identifying history can be retained after an edition ends or an account is deleted.</p></>,
                },
                {
                    id: "contact-us",
                    number: "08",
                    title: "Contact Us",
                    content: (
                        <p>
                            If you have any questions about this Privacy Policy, please contact us at{" "}
                            <a href="mailto:reluclub@av.amrita.edu">reluclub@av.amrita.edu</a>.
                        </p>
                    ),
                },
            ]}
        />
    );
}
