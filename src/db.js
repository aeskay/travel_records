import { db, auth } from './firebase';
import { getLocalMedia } from './utils/mediaStore';
import {
    collection,
    getDocs,
    getDoc,
    doc,
    setDoc,
    addDoc,
    deleteDoc,
    updateDoc,
    query,
    where,
    orderBy,
    writeBatch,
    onSnapshot
} from 'firebase/firestore';

// Collection refs
const sectionsRef = collection(db, 'sections');
const detailsRef = collection(db, 'details');
const privateNotesRef = collection(db, 'private_notes');
const projectsRef = collection(db, 'projects');

// Helper to snapshot to array
const snapToData = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data(), docId: d.id }));

// Helper to snapshot details (ensures true doc ID is never overwritten by corrupted data)
const detailsSnapToData = (snap) => snap.docs.map(d => ({ ...d.data(), id: d.id, docId: d.id }));

// Helper to extract short ID from a potentially composite ID
const getShortId = (section, projectId) => {
    let sid = section.id || section.docId || "";
    if (projectId) {
        // Recursively remove project prefix to handle "double-prefixed" older IDs (e.g. Proj_Proj_Sec)
        while (sid.startsWith(`${projectId}_`)) {
            sid = sid.substring(projectId.length + 1);
        }
    }
    return sid;
};

export const GLOBAL_ADMIN_EMAIL = 'samuel.alalade@ttu.edu';

const buildProjectMemberLists = (project, extraEmail = null) => {
    const memberSet = new Set();
    const adminSet = new Set();

    if (Array.isArray(project?.memberEmails)) {
        project.memberEmails.forEach(e => {
            const v = String(e || '').trim().toLowerCase();
            if (v && v.includes('@')) memberSet.add(v);
        });
    }
    if (Array.isArray(project?.adminEmails)) {
        project.adminEmails.forEach(e => {
            const v = String(e || '').trim().toLowerCase();
            if (v && v.includes('@')) {
                adminSet.add(v);
                memberSet.add(v);
            }
        });
    }
    if (Array.isArray(project?.users)) {
        project.users.forEach(u => {
            const v = String(u?.email || '').trim().toLowerCase();
            if (v && v.includes('@')) {
                memberSet.add(v);
                if (u.role === 'admin') adminSet.add(v);
            }
        });
    }
    const creatorEmail = String(project?.createdByEmail || '').trim().toLowerCase();
    if (creatorEmail && creatorEmail.includes('@')) {
        memberSet.add(creatorEmail);
        adminSet.add(creatorEmail);
    }
    const creator = String(project?.createdBy || '').trim().toLowerCase();
    if (creator && creator.includes('@')) {
        memberSet.add(creator);
        adminSet.add(creator);
    }
    if (extraEmail && extraEmail.includes('@')) {
        const norm = extraEmail.trim().toLowerCase();
        memberSet.add(norm);
        adminSet.add(norm);
    }

    return {
        memberEmails: Array.from(memberSet),
        adminEmails: Array.from(adminSet),
    };
};

export const canUserAccessProject = (project, user) => {
    if (!project || !user) return false;
    const email = (user.email || '').trim().toLowerCase();
    const uname = (user.username || user.displayName || '').trim().toLowerCase();
    const emailPrefix = email.split('@')[0];

    if (email === GLOBAL_ADMIN_EMAIL) return true;
    if (user.uid && project.ownerUid && project.ownerUid === user.uid) return true;
    if (email && Array.isArray(project.memberEmails) && project.memberEmails.includes(email)) return true;

    const creator = (project.createdBy || '').trim().toLowerCase();
    if (creator && ((uname && creator === uname) || (email && creator === email) || (emailPrefix && creator === emailPrefix))) {
        return true;
    }
    if (email && Array.isArray(project.users) && project.users.some(u => (u.email || '').trim().toLowerCase() === email)) {
        return true;
    }
    if (!project.users && !project.createdBy && !Array.isArray(project.memberEmails)) {
        return true;
    }
    return false;
};

export const getProjects = async () => {
    const currentUser = auth.currentUser;
    const email = (currentUser?.email || '').trim().toLowerCase();

    if (email && email !== GLOBAL_ADMIN_EMAIL) {
        const q = query(projectsRef, where('memberEmails', 'array-contains', email));
        const snap = await getDocs(q);
        return snapToData(snap).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    const q = query(projectsRef, orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snapToData(snap);
};

export const getProject = async (projectId) => {
    const d = await getDoc(doc(projectsRef, projectId));
    if (d.exists()) {
        return { id: d.id, ...d.data() };
    }
    return null;
};

export const createProject = async (name, username) => {
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);

    const currentUser = auth.currentUser;
    const ownerEmail = (currentUser?.email || (username?.includes('@') ? username : '')).trim().toLowerCase();
    const ownerUid = currentUser?.uid || null;

    const newProject = {
        name,
        createdBy: username,
        createdByEmail: ownerEmail || null,
        ownerUid,
        memberEmails: ownerEmail ? [ownerEmail] : [],
        adminEmails: ownerEmail ? [ownerEmail] : [],
        createdAt: new Date().toISOString(),
        startDate: today.toISOString().split('T')[0], // YYYY-MM-DD
        endDate: tomorrow.toISOString().split('T')[0], // YYYY-MM-DD
        users: [{ email: ownerEmail || username, role: 'admin' }] // Creator is always admin
    };
    const docRef = await addDoc(projectsRef, newProject);
    return { id: docRef.id, ...newProject };
};

export const updateProject = async (projectId, data, username) => {
    await updateDoc(doc(projectsRef, projectId), {
        ...data,
        lastModified: new Date().toISOString(),
        lastModifiedBy: username || 'anon'
    });
};

export const manageProjectUsers = async (projectId, action, payload, username) => {
    const projectRef = doc(projectsRef, projectId);
    const projectSnap = await getDoc(projectRef);
    if (!projectSnap.exists()) throw new Error("Project not found");

    const project = projectSnap.data();
    let users = [...(project.users || [])];
    const targetEmail = (payload?.email || '').trim().toLowerCase();
    if (!targetEmail) throw new Error("Valid email is required");

    if (action === 'add') {
        if (users.find(u => (u.email || '').trim().toLowerCase() === targetEmail)) throw new Error("User already exists");
        users.push({ email: targetEmail, role: payload.role || 'viewer' });
    } else if (action === 'remove') {
        users = users.filter(u => (u.email || '').trim().toLowerCase() !== targetEmail);
    } else if (action === 'updateRole') {
        users = users.map(u => (u.email || '').trim().toLowerCase() === targetEmail ? { ...u, role: payload.role } : u);
    }

    const { memberEmails, adminEmails } = buildProjectMemberLists({
        ...project,
        users,
        memberEmails: [],
        adminEmails: [],
    });

    await updateDoc(projectRef, {
        users,
        memberEmails,
        adminEmails,
        lastModified: new Date().toISOString(),
        lastModifiedBy: username
    });
};

const commitDeletesInChunks = async (refs) => {
    for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db);
        refs.slice(i, i + 400).forEach(ref => batch.delete(ref));
        await batch.commit();
    }
};

export const deleteProject = async (projectId) => {
    if (!projectId) return;

    const [sectionsSnap, detailsSnap, notesSnap] = await Promise.all([
        getDocs(query(sectionsRef, where('projectId', '==', projectId))),
        getDocs(query(detailsRef, where('projectId', '==', projectId))),
        getDocs(query(privateNotesRef, where('projectId', '==', projectId)))
    ]);

    const refs = [
        ...sectionsSnap.docs.map(d => d.ref),
        ...detailsSnap.docs.map(d => d.ref),
        ...notesSnap.docs.map(d => d.ref),
        doc(collection(db, 'user_plans'), `PLAN_${projectId}`),
        doc(projectsRef, projectId)
    ];

    await commitDeletesInChunks(refs);
};

export const getSections = async (username, projectId) => {
    try {
        console.log(`[getSections] Fetching for projectId: ${projectId}`);
        const sectionsRef = collection(db, "sections");
        let q;

        if (projectId) {
            q = query(sectionsRef, where("projectId", "==", projectId));
        } else {
            q = query(sectionsRef, where("username", "==", username));
        }

        const querySnapshot = await getDocs(q);
        const rawSections = snapToData(querySnapshot);
        console.log(`[getSections] Found: ${rawSections.length} raw records.`);

        // Deduplicate using a Map based on the Short ID
        // If multiple versions exist (due to the prefixing bug), pick the one with latest lastModified
        const dedupMap = new Map();

        rawSections.forEach(s => {
            const sid = getShortId(s, projectId);
            const current = dedupMap.get(sid);

            if (!current || new Date(s.lastModified || 0) > new Date(current.lastModified || 0)) {
                dedupMap.set(sid, s);
            }
        });

        const sections = Array.from(dedupMap.values());
        console.log(`[getSections] Returning: ${sections.length} unique sections.`);

        // Sort by the display ID
        return sections.sort((a, b) => (a.id || "").localeCompare(b.id || ""));

    } catch (error) {
        console.error("Error getting sections:", error);
        return [];
    }
};

export const addSection = async (section, username, projectId) => {
    if (!projectId && !section.projectId) throw new Error("Project ID is required for addSection");
    const pid = projectId || section.projectId;

    // Normalize ID to prevent double-prefixing (e.g. TripA_TripA_Sec1)
    const shortId = getShortId(section, pid);
    const compositeDocId = `${pid}_${shortId}`;

    const data = {
        ...section,
        id: shortId, // Ensure internal ID is short
        projectId: pid,
        lastModifiedBy: username || 'anon',
        lastModified: new Date().toISOString()
    };
    delete data.docId;
    await setDoc(doc(sectionsRef, compositeDocId), data, { merge: true });
    return { docId: compositeDocId, id: shortId };
};

export const renameOrUpdateSection = async (oldSection, updatedSection, username, projectId) => {
    if (!projectId && !oldSection?.projectId && !updatedSection?.projectId) {
        throw new Error("Project ID is required");
    }
    const pid = projectId || updatedSection.projectId || oldSection.projectId;
    const oldShortId = getShortId(oldSection, pid);
    const oldDocId = oldSection.docId || `${pid}_${oldShortId}`;

    const rawNewId = (updatedSection.id || '').trim();
    if (!rawNewId) {
        throw new Error("Section ID cannot be empty.");
    }
    const newShortId = getShortId({ id: rawNewId }, pid);
    const newDocId = `${pid}_${newShortId}`;

    // If Section ID did not change, perform standard update
    if (newShortId === oldShortId && newDocId === oldDocId) {
        await addSection({ ...updatedSection, id: newShortId }, username, pid);
        return { docId: newDocId, id: newShortId, renamed: false };
    }

    // Check that the target Section ID doesn't already exist in this project
    const existingTargetSnap = await getDoc(doc(sectionsRef, newDocId));
    if (existingTargetSnap.exists()) {
        throw new Error(`A section with ID "${newShortId}" already exists in this trip.`);
    }

    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();

    // 1. Create the new section document with the updated ID and fields
    const newSectionData = {
        ...oldSection,
        ...updatedSection,
        id: newShortId,
        projectId: pid,
        lastModifiedBy: username || 'anon',
        lastModified: nowIso
    };
    delete newSectionData.docId;
    batch.set(doc(sectionsRef, newDocId), newSectionData);

    // 2. Re-link all shared details/notes/photos pointing to the old section docId
    const detailsQ = query(detailsRef, where('sectionId', '==', oldDocId));
    const detailsSnap = await getDocs(detailsQ);
    detailsSnap.docs.forEach(d => {
        batch.update(d.ref, {
            sectionId: newDocId,
            projectId: pid
        });
    });

    // 3. Migrate any private notes for this section in this project
    const privateNotesQ = query(
        privateNotesRef,
        where('projectId', '==', pid),
        where('sectionId', '==', oldShortId)
    );
    const privateNotesSnap = await getDocs(privateNotesQ);
    privateNotesSnap.docs.forEach(nDoc => {
        const noteData = nDoc.data();
        const noteUser = noteData.username || username || 'anon';
        const newNoteDocId = `${pid}_${newShortId}_${noteUser}`;
        batch.set(doc(privateNotesRef, newNoteDocId), {
            ...noteData,
            sectionId: newShortId,
            projectId: pid,
            lastModified: nowIso
        });
        batch.delete(nDoc.ref);
    });

    // 4. Delete the old section document
    batch.delete(doc(sectionsRef, oldDocId));

    await batch.commit();
    return { docId: newDocId, id: newShortId, renamed: true };
};

export const addSections = async (sections, username, { merge = false, projectId = null } = {}) => {
    if (!projectId) throw new Error("Project ID is required for addSections");
    const batch = writeBatch(db);
    let count = 0;

    for (const section of sections) {
        const shortId = getShortId(section, projectId);
        const compositeDocId = `${projectId}_${shortId}`;
        const docRef = doc(sectionsRef, compositeDocId);

        const data = {
            ...section,
            id: shortId,
            projectId: projectId,
            lastModifiedBy: username || 'anon',
            lastModified: new Date().toISOString()
        };

        if (merge) {
            batch.set(docRef, data, { merge: true });
        } else {
            batch.set(docRef, data);
        }
        count++;
        if (count >= 400) {
            await batch.commit();
            count = 0;
        }
    }
    if (count > 0) await batch.commit();
};

export const getDetails = async (sectionDocId, username) => {
    const q = query(
        detailsRef,
        where('sectionId', '==', sectionDocId),
    );
    const snap = await getDocs(q);
    const data = detailsSnapToData(snap);
    return data.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
};

export const subscribeToDetails = (sectionDocId, username, callback) => {
    const q = query(
        detailsRef,
        where('sectionId', '==', sectionDocId)
    );

    return onSnapshot(q, (snapshot) => {
        const data = detailsSnapToData(snapshot);
        const sortedData = data.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        callback(sortedData);
    }, (error) => {
        console.error("Error subscribing to details:", error);
        callback([]);
    });
};

export const addDetail = async (detail, username) => {
    // detail.sectionId should be the section's docId (composite)
    await addDoc(detailsRef, {
        ...detail,
        createdBy: detail.createdBy || username || null,
    });
};

export const updateDetail = async (detail, username) => {
    const { id, ...data } = detail;
    await updateDoc(doc(detailsRef, id), data);
};

export const deleteDetail = async (id, username) => {
    await deleteDoc(doc(detailsRef, id));
};

export const deleteSection = async (sectionDocId, _username, projectId = null) => {
    if (!sectionDocId) return;
    const refs = [doc(sectionsRef, sectionDocId)];

    const detailsSnap = await getDocs(query(detailsRef, where('sectionId', '==', sectionDocId)));
    detailsSnap.docs.forEach(d => refs.push(d.ref));

    let pid = projectId;
    let shortId = null;
    if (!pid || !sectionDocId.startsWith(`${pid}_`)) {
        const secSnap = await getDoc(doc(sectionsRef, sectionDocId));
        if (secSnap.exists()) {
            const data = secSnap.data();
            pid = pid || data.projectId;
            shortId = getShortId({ ...data, docId: sectionDocId }, pid);
        }
    } else {
        shortId = sectionDocId.substring(pid.length + 1);
    }

    if (pid && shortId) {
        const notesSnap = await getDocs(query(
            privateNotesRef,
            where('projectId', '==', pid),
            where('sectionId', '==', shortId)
        ));
        notesSnap.docs.forEach(d => refs.push(d.ref));
    }

    await commitDeletesInChunks(refs);
};

export const clearSections = async (username) => {
    console.warn("clearSections not fully implemented for Firestore shared DB to prevent accidental data loss.");
};

export const getAllData = async (username) => {
    const sectionsSnap = await getDocs(sectionsRef);
    const detailsSnap = await getDocs(detailsRef);
    return {
        sections: snapToData(sectionsSnap),
        details: detailsSnapToData(detailsSnap)
    };
};



export const getPrivateNote = async (sectionId, username, projectId) => {
    if (!projectId) return null;
    const uid = auth.currentUser?.uid;
    const candidateIds = [];
    if (uid) candidateIds.push(`${projectId}_${sectionId}_${uid}`);
    if (username) candidateIds.push(`${projectId}_${sectionId}_${username}`);

    for (const noteId of candidateIds) {
        try {
            const d = await getDoc(doc(privateNotesRef, noteId));
            if (d.exists()) {
                return { id: d.id, ...d.data() };
            }
        } catch (e) {
            console.error("Error fetching private note:", e);
        }
    }
    return null;
};

export const savePrivateNote = async (sectionId, username, content, projectId) => {
    if (!projectId) return;
    const uid = auth.currentUser?.uid;
    const email = (auth.currentUser?.email || '').trim().toLowerCase() || null;
    const noteId = uid ? `${projectId}_${sectionId}_${uid}` : `${projectId}_${sectionId}_${username}`;
    await setDoc(doc(privateNotesRef, noteId), {
        sectionId,
        projectId,
        username,
        ownerUid: uid || null,
        ownerEmail: email,
        content,
        lastModified: new Date().toISOString()
    });
};

export const restoreData = async (data, username) => {
    // Careful with this!
    if (data.sections) await addSections(data.sections, username);
    if (data.details) {
        for (const d of data.details) {
            await addDetail(d, username);
        }
    }
};

export const saveSharedDaysPlan = async (projectId, plan) => {
    if (!projectId) return;
    const planRef = collection(db, 'user_plans');
    // Save to a specific document for this project
    await setDoc(doc(planRef, 'PLAN_' + projectId), {
        plan,
        projectId,
        lastModified: new Date().toISOString()
    });
};

export const getSharedDaysPlan = async (projectId) => {
    if (!projectId) return [];
    const planRef = collection(db, 'user_plans');
    try {
        const d = await getDoc(doc(planRef, 'PLAN_' + projectId));
        if (d.exists()) {
            return d.data().plan || [];
        }
    } catch (e) {
        console.error("Error fetching shared days plan:", e);
    }
    return [];
};

// --- Data Management (Scoped) ---

export const getProjectData = async (projectId) => {
    if (!projectId) throw new Error("Project ID required");

    // Fetch only sections for this project
    const sectionsQuery = query(sectionsRef, where("projectId", "==", projectId));
    const sectionsSnap = await getDocs(sectionsQuery);
    const sections = snapToData(sectionsSnap);

    // Fetch details for these sections
    const detailsQuery = query(detailsRef, where("projectId", "==", projectId));
    const detailsSnap = await getDocs(detailsQuery);
    const details = detailsSnapToData(detailsSnap);

    // Fetch private notes
    const notesQuery = query(privateNotesRef, where("projectId", "==", projectId));
    const notesSnap = await getDocs(notesQuery);
    const notes = snapToData(notesSnap);

    return {
        metadata: {
            projectId,
            exportedAt: new Date().toISOString(),
            version: "2.0" // Scoped version
        },
        sections,
        details,
        notes
    };
};

export const restoreProjectData = async (data, targetProjectId, username) => {
    if (!targetProjectId) throw new Error("Target Project ID required");
    if (!data || !data.sections) throw new Error("Invalid backup file format");

    console.log(`[Restore] Restoring to project ${targetProjectId}...`);
    const batch = writeBatch(db);
    let opCount = 0;

    const sections = data.sections || [];
    const details = data.details || [];
    const notes = data.notes || [];

    // 2. Import Sections
    for (const section of sections) {
        const realId = section.id;
        const newDocId = `${targetProjectId}_${realId}`;

        batch.set(doc(sectionsRef, newDocId), {
            ...section,
            projectId: targetProjectId,
            lastModifiedBy: username || 'restore',
            lastModified: new Date().toISOString()
        });
        opCount++;
        if (opCount >= 400) { await batch.commit(); opCount = 0; }
    }

    // 3. Import Details
    for (const detail of details) {
        let shortSectionId = detail.sectionId;
        // Try to recover short ID from scoped ID if needed
        if (shortSectionId.includes('_')) {
            const parent = sections.find(s => s.docId === detail.sectionId || s.id === detail.sectionId);
            if (parent) shortSectionId = parent.id;
            else shortSectionId = shortSectionId.split('_').pop(); // Fallback
        }

        const newSectionDocId = `${targetProjectId}_${shortSectionId}`;
        const newDetailId = detail.docId ? `${targetProjectId}_${detail.docId}` : doc(detailsRef).id;
        const newRef = doc(collection(db, 'details'));

        const newDetailData = {
            ...detail,
            sectionId: newSectionDocId,
            projectId: targetProjectId
        };
        delete newDetailData.docId;
        delete newDetailData.id;

        batch.set(newRef, newDetailData);
        opCount++;
        if (opCount >= 400) { await batch.commit(); opCount = 0; }
    }

    // 4. Import Notes
    for (const note of notes) {
        const shortSectionId = note.sectionId;
        if (!shortSectionId) continue;

        const newNoteId = `${targetProjectId}_${shortSectionId}_${note.username}`;

        batch.set(doc(privateNotesRef, newNoteId), {
            ...note,
            projectId: targetProjectId,
            lastModified: new Date().toISOString()
        });
        opCount++;
        if (opCount >= 400) { await batch.commit(); opCount = 0; }
    }

    if (opCount > 0) await batch.commit();
    return { success: true, count: sections.length };
};

export const duplicateProject = async (sourceProjectId, newName, username) => {
    // 1. Create new project
    const newProject = await createProject(newName, username);
    const targetId = newProject.id;
    console.log(`[Duplicate] Created ${targetId}, copying from ${sourceProjectId}`);

    // 2. Fetch source data
    const sourceData = await getProjectData(sourceProjectId);

    // 3. Restore to new project
    await restoreProjectData(sourceData, targetId, username);

    return newProject;
};

export const getSectionCountsForProject = async (projectId) => {
    if (!projectId) return { total: 0, evaluated: 0 };
    try {
        const q = query(sectionsRef, where('projectId', '==', projectId));
        const snap = await getDocs(q);
        const raw = snapToData(snap);

        // Apply the same deduplication as getSections so counts match what the user sees
        const dedupMap = new Map();
        raw.forEach(s => {
            const sid = getShortId(s, projectId);
            const current = dedupMap.get(sid);
            if (!current || new Date(s.lastModified || 0) > new Date(current.lastModified || 0)) {
                dedupMap.set(sid, s);
            }
        });

        const sections = Array.from(dedupMap.values());
        const total = sections.length;
        const evaluated = sections.filter(s => s.status === 'Evaluated').length;
        return { total, evaluated };
    } catch (e) {
        console.error('Error fetching section counts:', e);
        return { total: 0, evaluated: 0 };
    }
};

export const cloneSectionToProject = async (section, targetProjectId, targetType, username) => {
    if (!targetProjectId) throw new Error("Target Project ID required for cloning");
    const sourceProjectId = section.projectId;
    const realId = section.id;
    const newDocId = `${targetProjectId}_${realId}`;
    
    // 1. Fetch source details and notes
    const sourceDocId = `${sourceProjectId}_${realId}`;
    const detailsQuery = query(detailsRef, where("sectionId", "==", sourceDocId));
    const detailsSnap = await getDocs(detailsQuery);
    const details = detailsSnapToData(detailsSnap);
    
    const noteId = `${sourceProjectId}_${realId}_${username}`;
    const noteSnap = await getDoc(doc(privateNotesRef, noteId));
    
    const batch = writeBatch(db);
    
    // 2. Clone section
    const newSectionData = {
        ...section,
        type: targetType || section.type,
        projectId: targetProjectId,
        lastModifiedBy: username,
        lastModified: new Date().toISOString()
    };
    // Ensure we don't carry over the old composite docId
    delete newSectionData.docId; 
    
    batch.set(doc(sectionsRef, newDocId), newSectionData, { merge: true });
    
    // 3. Clone details
    for (const detail of details) {
        const newDetailRef = doc(collection(db, 'details'));
        const newDetailData = {
            ...detail,
            sectionId: newDocId,
            projectId: targetProjectId
        };
        delete newDetailData.docId; // Remove old docId
        delete newDetailData.id; // Remove old id to prevent overriding the auto-generated ID
        batch.set(newDetailRef, newDetailData);
    }
    
    // 4. Clone note if exists
    if (noteSnap.exists()) {
        const newNoteId = `${targetProjectId}_${realId}_${username}`;
        batch.set(doc(privateNotesRef, newNoteId), {
            ...noteSnap.data(),
            projectId: targetProjectId,
            sectionId: realId,
            lastModified: new Date().toISOString()
        });
    }
    
    await batch.commit();
    return newDocId;
};

export const moveSectionToProject = async (section, targetProjectId, targetType, username) => {
    if (!targetProjectId) throw new Error("Target Project ID required for moving");
    
    // 1. Clone to target project
    await cloneSectionToProject(section, targetProjectId, targetType, username);
    
    // 2. Delete from source project
    const sourceProjectId = section.projectId;
    const realId = section.id;
    const sourceDocId = `${sourceProjectId}_${realId}`;
    
    const batch = writeBatch(db);
    batch.delete(doc(sectionsRef, sourceDocId));
    
    const detailsQuery = query(detailsRef, where("sectionId", "==", sourceDocId));
    const detailsSnap = await getDocs(detailsQuery);
    detailsSnap.forEach(d => {
        batch.delete(d.ref);
    });
    
    const noteId = `${sourceProjectId}_${realId}_${username}`;
    batch.delete(doc(privateNotesRef, noteId));
    
    await batch.commit();
};

export const getSectionOccurrencesAcrossProjects = async (sectionShortId, currentProjectId) => {
    if (!sectionShortId) return [];
    try {
        const projects = await getProjects();
        const otherProjects = projects.filter(p => p.id !== currentProjectId);

        const matches = await Promise.all(
            otherProjects.map(async (project) => {
                try {
                    const projSections = await getSections(null, project.id);
                    const found = projSections.find(s => getShortId(s, project.id) === sectionShortId);
                    if (found) {
                        return {
                            projectId: project.id,
                            projectName: project.name || project.id,
                            project,
                            section: { ...found, id: sectionShortId, projectId: project.id },
                        };
                    }
                    return null;
                } catch {
                    return null;
                }
            })
        );

        return matches.filter(Boolean);
    } catch (error) {
        console.error('Error fetching section occurrences across projects:', error);
        return [];
    }
};

export const getAllSectionsCatalog = async (currentProjectId = null) => {
    try {
        const projects = await getProjects();
        const sectionsByProject = await Promise.all(
            projects.map(async (proj) => ({
                project: proj,
                sections: await getSections(null, proj.id),
            }))
        );

        const bySectionId = new Map();
        sectionsByProject.forEach(({ project, sections }) => {
            sections.forEach(sec => {
                const sid = getShortId(sec, project.id);
                if (!sid) return;
                const normalized = { ...sec, id: sid, projectId: project.id };

                let entry = bySectionId.get(sid);
                if (!entry) {
                    entry = {
                        id: sid,
                        inCurrentTrip: false,
                        latestSection: normalized,
                        trips: [],
                    };
                    bySectionId.set(sid, entry);
                }
                if (project.id === currentProjectId) {
                    entry.inCurrentTrip = true;
                }
                entry.trips.push({
                    projectId: project.id,
                    projectName: project.name || project.id,
                    section: normalized,
                    isCurrent: project.id === currentProjectId,
                });
                if (new Date(normalized.lastModified || 0) > new Date(entry.latestSection.lastModified || 0)) {
                    entry.latestSection = normalized;
                }
            });
        });

        return Array.from(bySectionId.values()).sort((a, b) => a.id.localeCompare(b.id));
    } catch (error) {
        console.error('Error building sections catalog:', error);
        return [];
    }
};

export const subscribeToPendingMediaCount = (callback, projectId = null) => {
    const email = (auth.currentUser?.email || '').trim().toLowerCase();
    let q;
    if (projectId) {
        q = query(detailsRef, where('projectId', '==', projectId));
    } else if (email === GLOBAL_ADMIN_EMAIL) {
        q = query(detailsRef, where('hasPendingMedia', '==', true));
    } else {
        callback({ localCount: 0, remoteCount: 0 });
        return () => {};
    }

    return onSnapshot(q, async (snapshot) => {
        let localCount = 0;
        let remoteCount = 0;
        for (const d of snapshot.docs) {
            const data = d.data();
            if (!data.hasPendingMedia || !Array.isArray(data.pendingMedia) || data.pendingMedia.length === 0 || data.mediaSyncError) {
                continue;
            }
            for (const mediaId of data.pendingMedia) {
                try {
                    const blob = await getLocalMedia(mediaId);
                    if (blob) localCount++;
                    else remoteCount++;
                } catch {
                    remoteCount++;
                }
            }
        }
        callback({ localCount, remoteCount });
    }, (error) => {
        console.error('Error subscribing to pending media count:', error);
        callback({ localCount: 0, remoteCount: 0 });
    });
};

const extractAuthorFromHtml = (html) => {
    if (!html || typeof html !== 'string') return '';
    const match = html.match(/<strong[^>]*>([^<]+)<\/strong>/i);
    return match ? match[1].trim() : '';
};

export const getPendingMediaDetails = async (projectId = null) => {
    const email = (auth.currentUser?.email || '').trim().toLowerCase();
    const projects = await getProjects();
    const projectsMap = new Map(projects.map(p => [p.id, p.name || p.id]));

    let detailsSnap;
    if (projectId) {
        detailsSnap = await getDocs(query(detailsRef, where('projectId', '==', projectId)));
    } else if (email === GLOBAL_ADMIN_EMAIL) {
        detailsSnap = await getDocs(query(detailsRef, where('hasPendingMedia', '==', true)));
    } else {
        return [];
    }

    const items = [];
    for (const d of detailsSnap.docs) {
        const data = d.data();
        if (!data.hasPendingMedia) continue;
        const pendingIds = Array.isArray(data.pendingMedia) ? data.pendingMedia : [];
        if (pendingIds.length === 0 && !data.mediaSyncError) continue;

        let pid = data.projectId || projectId || '';
        const secDocId = data.sectionId || '';
        let shortSectionId = secDocId;

        if (!pid && secDocId) {
            for (const projId of projectsMap.keys()) {
                if (secDocId.startsWith(`${projId}_`)) {
                    pid = projId;
                    break;
                }
            }
        }
        if (pid && secDocId.startsWith(`${pid}_`)) {
            shortSectionId = secDocId.substring(pid.length + 1);
        }

        let onThisDeviceCount = 0;
        let otherDeviceCount = 0;
        for (const mediaId of pendingIds) {
            try {
                const blob = await getLocalMedia(mediaId);
                if (blob) onThisDeviceCount++;
                else otherDeviceCount++;
            } catch {
                otherDeviceCount++;
            }
        }

        const author = data.createdBy || extractAuthorFromHtml(data.content) || 'Unknown';

        items.push({
            id: d.id,
            sectionDocId: secDocId,
            sectionId: shortSectionId || 'Unknown',
            projectId: pid,
            projectName: pid ? (projectsMap.get(pid) || pid) : 'Unknown Trip',
            author,
            timestamp: data.timestamp || null,
            pendingCount: pendingIds.length,
            onThisDeviceCount,
            otherDeviceCount,
            mediaSyncError: data.mediaSyncError || null,
        });
    }

    return items.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
};

export const backfillProjectPermissions = async () => {
    const currentUser = auth.currentUser;
    const currentEmail = (currentUser?.email || '').trim().toLowerCase();
    if (currentEmail !== GLOBAL_ADMIN_EMAIL) {
        throw new Error('Only the global administrator can run permission backfill.');
    }

    const [projectsSnap, detailsSnap, plansSnap] = await Promise.all([
        getDocs(projectsRef),
        getDocs(detailsRef),
        getDocs(collection(db, 'user_plans')),
    ]);

    const projectIds = projectsSnap.docs.map(d => d.id);
    let projectsUpdated = 0;
    let detailsUpdated = 0;
    let plansUpdated = 0;

    let batch = writeBatch(db);
    let opCount = 0;
    const flushIfNeeded = async () => {
        if (opCount >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            opCount = 0;
        }
    };

    for (const pDoc of projectsSnap.docs) {
        const p = pDoc.data();
        const { memberEmails, adminEmails } = buildProjectMemberLists(p, GLOBAL_ADMIN_EMAIL);
        const needsUpdate =
            !Array.isArray(p.memberEmails) ||
            !Array.isArray(p.adminEmails) ||
            memberEmails.some(e => !p.memberEmails.includes(e)) ||
            adminEmails.some(e => !p.adminEmails.includes(e));

        if (needsUpdate) {
            batch.update(pDoc.ref, {
                memberEmails,
                adminEmails,
                ownerUid: p.ownerUid || currentUser?.uid || null,
            });
            projectsUpdated++;
            opCount++;
            await flushIfNeeded();
        }
    }

    for (const dDoc of detailsSnap.docs) {
        const d = dDoc.data();
        if (!d.projectId && typeof d.sectionId === 'string') {
            const matchedPid = projectIds.find(pid => d.sectionId.startsWith(`${pid}_`));
            if (matchedPid) {
                batch.update(dDoc.ref, { projectId: matchedPid });
                detailsUpdated++;
                opCount++;
                await flushIfNeeded();
            }
        }
    }

    for (const plDoc of plansSnap.docs) {
        const pl = plDoc.data();
        if (!pl.projectId && plDoc.id.startsWith('PLAN_')) {
            const derivedPid = plDoc.id.substring(5);
            if (derivedPid) {
                batch.update(plDoc.ref, { projectId: derivedPid });
                plansUpdated++;
                opCount++;
                await flushIfNeeded();
            }
        }
    }

    if (opCount > 0) {
        await batch.commit();
    }

    return { projectsUpdated, detailsUpdated, plansUpdated };
};

export const clearPendingMediaFlag = async (detailId) => {
    if (!detailId) return;
    await updateDoc(doc(detailsRef, detailId), {
        pendingMedia: [],
        hasPendingMedia: false,
        mediaSyncError: null,
    });
};

export const prefetchTripOffline = async (projectId, knownSections = null) => {
    if (!projectId) return { sectionsCount: 0, detailsCount: 0 };
    const sections = knownSections && knownSections.length > 0
        ? knownSections
        : await getSections(null, projectId);

    const [, notesSnap, projectDetailsSnap] = await Promise.all([
        getSharedDaysPlan(projectId),
        getDocs(query(privateNotesRef, where('projectId', '==', projectId))),
        getDocs(query(detailsRef, where('projectId', '==', projectId))),
    ]);

    const seenDetailIds = new Set(projectDetailsSnap.docs.map(d => d.id));
    // Also fetch per-section details so legacy notes missing projectId are cached offline too
    await Promise.all(sections.map(async (sec) => {
        const snap = await getDocs(query(detailsRef, where('sectionId', '==', sec.docId)));
        snap.docs.forEach(d => seenDetailIds.add(d.id));
    }));

    return {
        sectionsCount: sections.length,
        detailsCount: seenDetailIds.size,
        notesCount: notesSnap.size,
    };
};

