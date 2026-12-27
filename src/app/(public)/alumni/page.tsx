import { getAlumni } from "@/services/alumni";
import { publicRead } from "@/lib/publicRead";
import { Alumni } from "@/types";
import { groupAlumniByBatch } from "@/lib/alumni";
import { publicMetadata } from '@/lib/seo';
import AlumniClient from "./AlumniClient";

export const metadata = publicMetadata('/alumni');
export const revalidate = 0;
const readAlumni = publicRead(getAlumni, 20_000);

export default async function AlumniPage() {
    let alumni: Alumni[] = [];
    try {
        alumni = await readAlumni();
    } catch {
        alumni = [];
    }

    const groups = groupAlumniByBatch(alumni).map((group) => ({
        title: group.title,
        members: group.members.map((member) => ({
            ...member,
            createdAt: null,
        })),
    }));

    return <AlumniClient groups={groups} />;
}
