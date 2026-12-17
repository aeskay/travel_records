import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Menu } from 'lucide-react';
import Sidebar from './components/Sidebar';
import SectionDetail from './components/SectionDetail';
import ImportModal from './components/ImportModal';
import ManualAddModal from './components/ManualAddModal';
import LoginScreen from './components/LoginScreen';
import SettingsView from './components/SettingsView';
import EditSectionModal from './components/EditSectionModal';
import TripMapView from './components/TripMapView';
import DashboardView from './components/DashboardView';
import ProjectSelection from './components/ProjectSelection';
import TransferSectionModal from './components/TransferSectionModal';
import SyncStatusButton from './components/SyncStatusButton';
import SyncStatusModal from './components/SyncStatusModal';
import { getSections, addSections, addSection, renameOrUpdateSection, deleteSection, getProject, cloneSectionToProject, moveSectionToProject, subscribeToPendingMediaCount, prefetchTripOffline } from './db';
import { parseCSV } from './utils/csvImporter';
import { UserProvider, useUser } from './context/UserContext';
import { NotificationProvider, useNotification } from './context/NotificationContext';
import { LocationProvider } from './context/LocationContext';
import { useMediaSync } from './hooks/useMediaSync';
import './index.css';
import './styles/App.css';

function AppContent() {
  const { user, loading } = useUser();
  const [currentProject, setCurrentProject] = useState(null);
  const { triggerSync, isSyncing: isSyncingMedia } = useMediaSync(currentProject?.id || null); // Start background sync for offline media
  const { showToast } = useNotification();
  const [sections, setSections] = useState([]);
  const [selectedSection, setSelectedSection] = useState(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [filterType, setFilterType] = useState('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(window.innerWidth < 768);
  const [editingSection, setEditingSection] = useState(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [currentView, setCurrentView] = useState('dashboard');
  const lastBackPressRef = useRef(0);
  const isExitingRef = useRef(false);
  const isPopTransitionRef = useRef(false);
  const suppressNextPopRef = useRef(0);
  const [pendingSection, setPendingSection] = useState(null);
  const activeProjectIdRef = useRef(null);
  const [pendingMedia, setPendingMedia] = useState({ localCount: 0, remoteCount: 0 });
  const [isCachingOffline, setIsCachingOffline] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  
  // Transfer modal state
  const [transferMode, setTransferMode] = useState(null); // 'clone' or 'move'
  const [transferSection, setTransferSection] = useState(null);

  const selectProject = useCallback((project, nextPendingSection = null) => {
    const nextId = project?.id || null;
    activeProjectIdRef.current = nextId;
    setSections([]);
    setSelectedSection(null);
    setCurrentView('dashboard');
    setFilterType('all');
    setEditingSection(null);
    setTransferMode(null);
    setTransferSection(null);
    setPendingSection(nextPendingSection);
    setCurrentProject(project || null);
  }, []);

  const hasOpenModal = Boolean(
    editingSection || isImportModalOpen || isManualModalOpen || transferMode || showSyncModal
  );

  let baseDepth = 1; // 1 = Home (Trip Selection)
  if (currentProject) {
    if (currentView !== 'dashboard' && selectedSection) {
      baseDepth = 4; // Map / Settings opened while viewing a Section
    } else if (selectedSection || currentView !== 'dashboard') {
      baseDepth = 3; // Section Detail OR Trip Map / Settings
    } else {
      baseDepth = 2; // Trip Overview (dashboard)
    }
  }
  const targetDepth = baseDepth + (hasOpenModal ? 1 : 0);

  const ensureHistorySeeded = useCallback(() => {
    if (window.history.state?._appSeeded) return true;
    // Wait for genuine user activation before seeding history so Chrome doesn't skip entries on Back
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      return false;
    }
    window.history.replaceState({ _appSeeded: true, _depth: 0, page: 'guard' }, '', '');
    window.history.pushState({ _appSeeded: true, _depth: 1 }, '', '');
    return true;
  }, []);

  // Seed base [guard(0), home(1)] on first genuine user tap/key press
  useEffect(() => {
    if (window.history.state?._appSeeded) return;
    const handleFirstActivation = () => {
      ensureHistorySeeded();
    };
    window.addEventListener('pointerdown', handleFirstActivation, { capture: true, passive: true, once: true });
    window.addEventListener('keydown', handleFirstActivation, { capture: true, passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstActivation, { capture: true });
      window.removeEventListener('keydown', handleFirstActivation, { capture: true });
    };
  }, [ensureHistorySeeded]);

  // Keep browser history depth synced ONLY for forward or UI-triggered transitions (never after popstate)
  useEffect(() => {
    if (isPopTransitionRef.current) {
      isPopTransitionRef.current = false;
      return;
    }
    if (!ensureHistorySeeded()) return;

    const currentDepth = typeof window.history.state?._depth === 'number'
      ? window.history.state._depth
      : 1;

    if (targetDepth > currentDepth) {
      for (let d = currentDepth + 1; d <= targetDepth; d++) {
        window.history.pushState({ _appSeeded: true, _depth: d }, '', '');
      }
    } else if (targetDepth < currentDepth) {
      suppressNextPopRef.current += 1;
      window.history.go(targetDepth - currentDepth);
    }
  }, [targetDepth, ensureHistorySeeded]);

  useEffect(() => {
    const handlePopState = (event) => {
      if (isExitingRef.current) return;
      if (suppressNextPopRef.current > 0) {
        suppressNextPopRef.current -= 1;
        return;
      }

      // Close open modals first if any
      if (editingSection) {
        isPopTransitionRef.current = true;
        setEditingSection(null);
        return;
      }
      if (isImportModalOpen) {
        isPopTransitionRef.current = true;
        setIsImportModalOpen(false);
        return;
      }
      if (isManualModalOpen) {
        isPopTransitionRef.current = true;
        setIsManualModalOpen(false);
        return;
      }
      if (transferMode) {
        isPopTransitionRef.current = true;
        setTransferMode(null);
        setTransferSection(null);
        return;
      }
      if (showSyncModal) {
        isPopTransitionRef.current = true;
        setShowSyncModal(false);
        return;
      }

      // If in another view inside a project (e.g. Map / Settings), step back
      if (currentProject && currentView !== 'dashboard') {
        isPopTransitionRef.current = true;
        setCurrentView('dashboard');
        return;
      }

      // If viewing a section detail, return to Trip Overview
      if (currentProject && selectedSection) {
        isPopTransitionRef.current = true;
        setSelectedSection(null);
        setCurrentView('dashboard');
        return;
      }

      // If on Trip Overview, navigate back to Home (Trip Selection)
      if (currentProject) {
        isPopTransitionRef.current = true;
        selectProject(null);
        return;
      }

      // Already at Home (Trip Selection) -> double-back to exit cleanly
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        isExitingRef.current = true;
        window.history.back();
        setTimeout(() => {
          isExitingRef.current = false;
        }, 2500);
      } else {
        lastBackPressRef.current = now;
        showToast("Press back again to close app");
        if (event.state?._appSeeded) {
          suppressNextPopRef.current += 1;
          window.history.forward();
        } else {
          window.history.pushState({ _appSeeded: true, _depth: 1 }, '', '');
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [
    currentProject,
    currentView,
    selectedSection,
    editingSection,
    isImportModalOpen,
    isManualModalOpen,
    transferMode,
    showSyncModal,
    showToast,
    selectProject
  ]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToPendingMediaCount(setPendingMedia, currentProject?.id || null);
    return () => unsubscribe();
  }, [user, currentProject?.id]);

  const handleTriggerSync = useCallback(async () => {
    if (pendingMedia.localCount === 0 && pendingMedia.remoteCount > 0) {
      setShowSyncModal(true);
      return;
    }
    if (!navigator.onLine) {
      if (pendingMedia.localCount > 0 || pendingMedia.remoteCount > 0) {
        setShowSyncModal(true);
      } else {
        showToast('You are offline — media will sync automatically when connected.');
      }
      return;
    }
    const res = await triggerSync();
    if (res.uploaded > 0) {
      showToast(`Synced ${res.uploaded} media item(s)`);
    } else if (res.tooLarge > 0 || pendingMedia.remoteCount > 0) {
      setShowSyncModal(true);
    } else {
      showToast('All media is synced');
    }
  }, [triggerSync, pendingMedia.localCount, pendingMedia.remoteCount, showToast]);

  const loadSections = useCallback(async () => {
    if (!user || !currentProject) return;
    const targetProjectId = currentProject.id;
    const data = await getSections(user.username, targetProjectId);
    if (activeProjectIdRef.current !== targetProjectId) return;
    setSections(data || []);
  }, [user, currentProject]);

  useEffect(() => {
    if (user && currentProject) {
      loadSections();
    }
  }, [user, currentProject, loadSections]);

  // Sync selectedSection with sections state to reflect updates (like status changes)
  useEffect(() => {
    if (selectedSection && currentProject) {
      if (selectedSection.projectId && selectedSection.projectId !== currentProject.id) {
        setSelectedSection(null);
        return;
      }
      const updated = sections.find(s => s.docId === selectedSection.docId);
      if (updated && updated !== selectedSection) {
        setSelectedSection(updated);
      }
    }
  }, [sections, selectedSection, currentProject]);

  // When navigating from GlobalSearch or switching trips, select the pending section once sections load
  useEffect(() => {
    if (pendingSection && currentProject && sections.length > 0) {
      if (pendingSection.projectId && pendingSection.projectId !== currentProject.id) {
        return;
      }
      const found = sections.find(
        s => s.docId === pendingSection.docId || s.id === pendingSection.id
      );
      if (found) {
        setSelectedSection(found);
        setCurrentView('dashboard');
      }
      setPendingSection(null);
    }
  }, [sections, pendingSection, currentProject]);

  const handleImportComplete = () => {
    loadSections();
    setIsImportModalOpen(false);
  };

  const filteredSections = useMemo(() => {
    if (filterType === 'evaluated') return sections.filter(s => s.status === 'Evaluated');
    // Pending: Not evaluated AND has a test sequence (not excluded)
    if (filterType === 'pending') return sections.filter(s => s.status !== 'Evaluated' && (s.test_sequence && String(s.test_sequence).trim() !== ''));
    if (filterType === 'excluded') return sections.filter(s => !s.test_sequence || String(s.test_sequence).trim() === '');
    return sections;
  }, [sections, filterType]);

  const counts = useMemo(() => {
    const evaluated = sections.filter(s => s.status === 'Evaluated').length;
    const excluded = sections.filter(s => !s.test_sequence || String(s.test_sequence).trim() === '').length;
    // Pending count should also exclude the "excluded" sections
    const pending = sections.filter(s => s.status !== 'Evaluated' && (s.test_sequence && String(s.test_sequence).trim() !== '')).length;
    return {
      all: sections.length,
      evaluated,
      pending,
      excluded
    };
  }, [sections]);

  const allTypes = useMemo(() => [...new Set(sections.map(s => s.type).filter(Boolean))], [sections]);

  const orderedSections = useMemo(() => {
    return [...sections].sort((a, b) => {
      const seqA = a.test_sequence && String(a.test_sequence).trim() !== '' ? Number(a.test_sequence) : Infinity;
      const seqB = b.test_sequence && String(b.test_sequence).trim() !== '' ? Number(b.test_sequence) : Infinity;
      if (seqA !== seqB) return seqA - seqB;
      return (a.id || '').localeCompare(b.id || '');
    });
  }, [sections]);

  const handlePrepareOffline = useCallback(async () => {
    if (!currentProject?.id || isCachingOffline) return;
    setIsCachingOffline(true);
    try {
      const res = await prefetchTripOffline(currentProject.id, sections);
      showToast(`Cached ${res.sectionsCount} sections and ${res.detailsCount} notes for offline use`);
    } catch (err) {
      console.error('Offline prefetch failed:', err);
      showToast('Failed to cache trip for offline use');
    } finally {
      setIsCachingOffline(false);
    }
  }, [currentProject?.id, isCachingOffline, sections, showToast]);

  // Admin Check
  const isGlobalAdmin = user?.email === 'samuel.alalade@ttu.edu';
  const isAdmin = useMemo(() => {
    if (!user || !currentProject) return false;
    if (isGlobalAdmin) return true;
    if (currentProject.createdBy === user.username) return true;
    return currentProject.users?.find(u => u.email === user.email)?.role === 'admin';
  }, [currentProject, user, isGlobalAdmin]);

  const refreshProject = async () => {
    if (currentProject) {
      const updated = await getProject(currentProject.id);
      if (updated) setCurrentProject(updated);
    }
  };

  const handleChangeStatus = async (section, newStatus) => {
    if (!isAdmin) return;
    const updated = { ...section, status: newStatus };
    if (newStatus === 'Evaluated') {
      updated.evaluatedAt = new Date().toISOString();
    }
    await addSection(updated, user.username, currentProject.id);
    loadSections();
  };

  const handleChangeType = async (section, newType) => {
    if (!isAdmin) return;
    const updated = { ...section, type: newType };
    await addSection(updated, user.username, currentProject.id);
    loadSections();
  };

  const { showAlert } = useNotification();

  const handleDeleteSection = async (section) => {
    if (!isAdmin) {
      showAlert("Only administrators can delete sections.");
      return;
    }
    await deleteSection(section.docId, user.username, currentProject?.id);
    if (selectedSection?.docId === section.docId) setSelectedSection(null);
    loadSections();
  };

  // Auto-renumber: when a section is removed from the route (sequence cleared),
  // shift all subsequent sequence numbers down to fill the gap.
  const handleRemoveFromRoute = async (section) => {
    const removedSeq = Number(section.test_sequence);
    // Clear the removed section's sequence
    const updated = { ...section, test_sequence: '' };
    await addSection(updated, user.username, currentProject.id);
    // Find all sections with sequence > removedSeq and decrement
    const toRenumber = sections
      .filter(s => s.test_sequence && Number(s.test_sequence) > removedSeq)
      .sort((a, b) => Number(a.test_sequence) - Number(b.test_sequence));
    for (const s of toRenumber) {
      await addSection({ ...s, test_sequence: String(Number(s.test_sequence) - 1) }, user.username, currentProject.id);
    }
    loadSections();
  };

  const handleEditSection = async (updatedSection) => {
    if (!isAdmin || !editingSection) return;
    try {
      const oldDocId = editingSection.docId;
      const result = await renameOrUpdateSection(editingSection, updatedSection, user.username, currentProject.id);
      setEditingSection(null);
      const data = await getSections(user.username, currentProject.id);
      setSections(data || []);
      if (selectedSection && selectedSection.docId === oldDocId) {
        const newlyUpdated = (data || []).find(s => s.docId === result.docId || s.id === result.id);
        if (newlyUpdated) setSelectedSection(newlyUpdated);
      }
      if (result.renamed) {
        showToast(`Section ID updated to "${result.id}"`);
      }
    } catch (err) {
      showAlert(err.message || "Failed to update section.");
    }
  };

  const handleTransferSubmit = async (targetProjectId, targetType, options = {}) => {
    if (!user || !transferSection || !transferMode) return;
    
    if (transferMode === 'clone') {
      await cloneSectionToProject(transferSection, targetProjectId, targetType, user.username, options);
      showToast("Section cloned successfully!");
    } else if (transferMode === 'move') {
      await moveSectionToProject(transferSection, targetProjectId, targetType, user.username);
      showToast("Section moved successfully!");
      if (selectedSection?.docId === transferSection.docId) {
        setSelectedSection(null);
      }
    }
    setTransferMode(null);
    setTransferSection(null);
    loadSections();
  };

  const handleViewOnMap = (section) => {
    setSelectedSection(section);
    setCurrentView('map');
    if (window.innerWidth < 768) setSidebarCollapsed(true);
  };

  const handleUpdateSections = async (updatedSections) => {
    if (!isAdmin) return;
    await addSections(updatedSections, user.username, { merge: true, projectId: currentProject?.id });
    loadSections();
  };

  if (loading) return <div className="flex h-screen items-center justify-center text-muted">Loading...</div>;
  if (!user) return <LoginScreen />;

  if (!currentProject) {
    return (
      <ProjectSelection
        user={user}
        onSelectProject={(project) => {
          selectProject(project);
          // pendingSection will be consumed by the useEffect below
        }}
        onNavigateToSection={(section) => {
          // Defer until sections are loaded — store as pending
          setPendingSection(section);
        }}
      />
    );
  }

  return (
    <div className="app-container">
      <Sidebar
        sections={filteredSections}
        onSelectSection={(s) => { setSelectedSection(s); setCurrentView('dashboard'); if (window.innerWidth < 768) setSidebarCollapsed(true); }}
        selectedSectionId={selectedSection?.docId}
        onOpenImport={() => isAdmin && setIsImportModalOpen(true)}
        onOpenManual={() => isAdmin && setIsManualModalOpen(true)}
        filterType={filterType}
        setFilterType={setFilterType}
        isCollapsed={sidebarCollapsed}
        toggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
        counts={counts}
        onOpenSettings={() => { setCurrentView('settings'); if (window.innerWidth < 768) setSidebarCollapsed(true); }}
        onOpenMap={() => { setCurrentView('map'); if (window.innerWidth < 768) setSidebarCollapsed(true); }}
        allTypes={allTypes}
        onChangeStatus={handleChangeStatus}
        onChangeType={handleChangeType}
        onDeleteSection={handleDeleteSection}
        onEdit={(section) => setEditingSection(section)}
        onClone={(section) => { setTransferMode('clone'); setTransferSection(section); }}
        onMove={(section) => { setTransferMode('move'); setTransferSection(section); }}
        allSections={sections}
        username={user?.username}
        onViewOnMap={handleViewOnMap}
        isAdmin={isAdmin}
        projectName={currentProject.name}
        onSwitchProject={() => selectProject(null)}
        pendingMedia={pendingMedia}
        onTriggerSync={handleTriggerSync}
        isSyncingMedia={isSyncingMedia}
        onPrepareOffline={handlePrepareOffline}
        isCachingOffline={isCachingOffline}
      />

      <main className="main-content">
        <div className="mobile-header">
          <div className="flex items-center gap-2" style={{ minWidth: 0, flex: 1 }}>
            <button
              className="btn-icon"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            >
              <Menu size={24} />
            </button>
            <span
              className="font-bold text-lg cursor-pointer flex items-center gap-2"
              style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}
              onClick={() => {
                setSelectedSection(null);
                setCurrentView('dashboard');
              }}
            >
              <img src="/ttu-logo.svg" style={{ width: '24px', height: '24px', flexShrink: 0 }} alt="TTU Logo" />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>TechMRT Trip Records</span>
            </span>
          </div>

          {/* Mobile Online & Sync Status Icon (OneDrive-style) */}
          <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <SyncStatusButton
              isOnline={isOnline}
              isSyncing={isSyncingMedia}
              localPendingCount={pendingMedia.localCount}
              remotePendingCount={pendingMedia.remoteCount}
              onSync={handleTriggerSync}
            />
          </div>
        </div>

        <div className="h-full overflow-y-auto" style={{ touchAction: 'pan-y', overscrollBehavior: 'contain' }}>
          {currentView === 'map' ? (
            <TripMapView
              sections={sections}
              selectedSection={selectedSection}
              onSelectSection={setSelectedSection}
              onBack={() => setCurrentView('dashboard')}
              onUpdateSection={async (updated) => {
                await addSection(updated, user.username, currentProject.id);
                loadSections();
              }}
              onUpdateSections={handleUpdateSections}
              onRemoveFromRoute={handleRemoveFromRoute}
              username={user?.username}
              isAdmin={isAdmin}
              projectId={currentProject.id}
              project={currentProject}
              onUpdateProject={refreshProject}
            />
          ) : currentView === 'settings' ? (
            <SettingsView
              onClose={() => setCurrentView('dashboard')}
              isAdmin={isAdmin}
              currentProject={currentProject}
              onProjectUpdate={refreshProject}
            />
          ) : (
            selectedSection ? (
              <SectionDetail
                section={selectedSection}
                onUpdate={() => loadSections()}
                allTypes={allTypes}
                onChangeStatus={handleChangeStatus}
                onChangeType={handleChangeType}
                onDeleteSection={handleDeleteSection}
                onEdit={(section) => setEditingSection(section)}
                onClone={(section) => { setTransferMode('clone'); setTransferSection(section); }}
                onMove={(section) => { setTransferMode('move'); setTransferSection(section); }}
                onViewOnMap={handleViewOnMap}
                isAdmin={isAdmin}
                projectId={currentProject.id}
                projectName={currentProject.name}
                orderedSections={orderedSections}
                onSelectSection={(s) => setSelectedSection(s)}
                onOpenOtherProjectSection={(otherProject, otherSection) => {
                  selectProject(otherProject, otherSection);
                }}
              />
            ) : (
              <DashboardView
                sections={sections}
                counts={counts}
                projectId={currentProject.id}
                onPrepareOffline={handlePrepareOffline}
                isCachingOffline={isCachingOffline}
                onSelectSection={(s) => {
                  setSelectedSection(s);
                }}
              />
            )
          )}
        </div>
      </main>

      {isImportModalOpen && (
        <ImportModal
          onClose={() => setIsImportModalOpen(false)}
          onImportComplete={handleImportComplete}
          projectId={currentProject?.id}
        />
      )}

      {isManualModalOpen && (
        <ManualAddModal
          onClose={() => setIsManualModalOpen(false)}
          onComplete={async (newSection) => {
            await addSection(newSection, user.username, currentProject.id);
            loadSections();
            setIsManualModalOpen(false);
          }}
          existingTypes={sections.map(s => s.type)}
          projectId={currentProject?.id}
        />
      )}

      {editingSection && (
        <EditSectionModal
          section={editingSection}
          existingTypes={allTypes}
          onClose={() => setEditingSection(null)}
          onSave={handleEditSection}
        />
      )}

      {transferMode && transferSection && (
        <TransferSectionModal
          mode={transferMode}
          section={transferSection}
          currentProjectId={currentProject.id}
          onClose={() => { setTransferMode(null); setTransferSection(null); }}
          onTransfer={handleTransferSubmit}
        />
      )}

      {showSyncModal && (
        <SyncStatusModal
          projectId={currentProject?.id || null}
          isOnline={isOnline}
          isSyncing={isSyncingMedia}
          onSyncNow={async () => {
            const res = await triggerSync();
            if (res.uploaded > 0) {
              showToast(`Synced ${res.uploaded} media item(s)`);
            } else if (res.tooLarge > 0) {
              showToast('Some media exceeds the 1 MB Firestore limit and stays on this device');
            } else {
              showToast('No local media on this device to upload');
            }
          }}
          onClose={() => setShowSyncModal(false)}
        />
      )}
    </div>
  );
}

function App() {
  return (
    <NotificationProvider>
      <UserProvider>
        <LocationProvider>
          <AppContent />
        </LocationProvider>
      </UserProvider>
    </NotificationProvider>
  );
}

export default App;
