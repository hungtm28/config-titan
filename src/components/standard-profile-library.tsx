'use client';

import * as React from 'react';
import { ArrowDownUp, Download, FileUp, Plus, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/page-header';
import { compareStandardProfileJobs } from '@/lib/standard-profiles/compare';
import type { ComparisonRow, ComparisonSummary, JobComparisonOverview } from '@/lib/comparison/types';
import {
  getDriftLabel,
  detectTemplateDrift,
} from '@/lib/standard-profiles/drift';
import { createStandardProfileFromTemplate, extractStandardProfileJobs } from '@/lib/standard-profiles/extractor';
import { MAX_PROFILE_IMPORT_BYTES, exportStandardProfile, importStandardProfile } from '@/lib/standard-profiles/import-export';
import {
  deleteStandardProfile,
  listStandardProfiles,
  saveStandardProfile,
} from '@/lib/standard-profiles/repository';
import type {
  ProfileField,
  StandardProfileJob,
  StandardProfileSet,
  TechnicalParameters,
} from '@/lib/standard-profiles/types';
import type { TemplateCatalogEntry } from '@/lib/template-catalog';

type SortKey = 'standardName' | 'serviceType' | 'approvalStatus' | 'updatedAt' | 'source';
type SortState = { key: SortKey; direction: 'asc' | 'desc' };

const INITIAL_SORT: SortState = { key: 'standardName', direction: 'asc' };

export function StandardProfileLibrary({
  entries,
  availableEntries,
}: {
  entries: TemplateCatalogEntry[];
  availableEntries: TemplateCatalogEntry[];
}) {
  const [profiles, setProfiles] = React.useState<StandardProfileSet[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState('');
  const [serviceFilter, setServiceFilter] = React.useState('all');
  const [approvalFilter, setApprovalFilter] = React.useState('all');
  const [sourceFilter, setSourceFilter] = React.useState('all');
  const [sort, setSort] = React.useState<SortState>(INITIAL_SORT);
  const [selectedId, setSelectedId] = React.useState('');
  const [selectedTemplate, setSelectedTemplate] = React.useState(availableEntries[0]?.filename ?? '');
  const [standardName, setStandardName] = React.useState('');
  const [serviceType, setServiceType] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [error, setError] = React.useState('');
  const [editing, setEditing] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const [editService, setEditService] = React.useState('');
  const [editDescription, setEditDescription] = React.useState('');
  const [editVersion, setEditVersion] = React.useState('');
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [comparison, setComparison] = React.useState<{
    rows: ComparisonRow[];
    summary: ComparisonSummary;
    jobOverview: JobComparisonOverview;
  } | null>(null);
  const [comparing, setComparing] = React.useState(false);

  const refreshProfiles = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const localProfiles = await listStandardProfiles();
      setProfiles(localProfiles);
      setSelectedId((current) =>
        current && localProfiles.some((profile) => profile.standardId === current)
          ? current
          : '',
      );
    } catch (loadError) {
      setError(errorMessage(loadError, 'Unable to load personal profiles from this browser.'));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshProfiles();
  }, [refreshProfiles]);

  const selected = profiles.find((profile) => profile.standardId === selectedId) ?? null;
  const selectedDrift = selected ? detectTemplateDrift(selected, entries) : null;
  const serviceTypes = React.useMemo(
    () => [...new Set(profiles.map((profile) => profile.serviceType).filter(Boolean))].sort(),
    [profiles],
  );
  const visibleProfiles = React.useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return profiles
      .filter((profile) => {
        const drift = detectTemplateDrift(profile, entries);
        if (serviceFilter !== 'all' && profile.serviceType !== serviceFilter) return false;
        if (approvalFilter !== 'all' && profile.approvalStatus !== approvalFilter) return false;
        if (sourceFilter !== 'all' && drift.status !== sourceFilter) return false;
        const searchable = [
          profile.standardId,
          profile.standardName,
          profile.serviceType,
          profile.description,
          profile.standardVersion,
          profile.templateSource.filename,
          profile.templateSource.displayName,
          getDriftLabel(drift.status),
        ].join(' ').toLocaleLowerCase();
        return !normalizedQuery || searchable.includes(normalizedQuery);
      })
      .sort((left, right) => compareProfiles(left, right, sort));
  }, [approvalFilter, entries, profiles, query, serviceFilter, sort, sourceFilter]);

  const selectedSource = selectedDrift?.entry;
  const currentSourceAvailable = Boolean(
    selectedSource && selectedSource.validationStatus === 'valid',
  );

  const handleExtract = async () => {
    const source = availableEntries.find((entry) => entry.filename === selectedTemplate);
    if (!source) {
      setError('Select a valid, enabled template from the shared catalog first.');
      return;
    }
    if (!standardName.trim()) {
      setError('Enter a Standard Name before extracting.');
      return;
    }
    setError('');
    setMessage('');
    try {
      const response = await fetch(templateUrl(source.filename));
      if (!response.ok) throw new Error(`Template file request failed (${response.status}).`);
      const value: unknown = await response.json();
      const now = new Date().toISOString();
      const profile = createStandardProfileFromTemplate(value, source, {
        standardId: createId(),
        standardName: standardName.trim(),
        serviceType: serviceType.trim(),
        description: description.trim(),
        now,
      });
      await saveStandardProfile(profile);
      await refreshProfiles();
      setSelectedId(profile.standardId);
      setStandardName('');
      setServiceType('');
      setDescription('');
      setMessage(`Created personal Standard Profile from ${source.displayName}.`);
    } catch (extractError) {
      setError(errorMessage(extractError, 'Unable to extract a profile from this template.'));
    }
  };

  const handleSaveEdit = async () => {
    if (!selected) return;
    try {
      const updated = {
        ...selected,
        standardName: editName.trim(),
        serviceType: editService.trim(),
        description: editDescription.trim(),
        standardVersion: editVersion.trim(),
        updatedAt: new Date().toISOString(),
      };
      await saveStandardProfile(updated);
      await refreshProfiles();
      setEditing(false);
      setMessage('Personal Standard Profile updated.');
      setError('');
    } catch (saveError) {
      setError(errorMessage(saveError, 'Unable to save profile changes.'));
    }
  };

  const handleDuplicate = async () => {
    if (!selected) return;
    const now = new Date().toISOString();
    try {
      const duplicate = {
        ...selected,
        standardId: createId(),
        standardName: `${selected.standardName} (copy)`,
        approvalStatus: 'draft' as const,
        createdAt: now,
        updatedAt: now,
      };
      await saveStandardProfile(duplicate);
      await refreshProfiles();
      setSelectedId(duplicate.standardId);
      setMessage('Created a separate personal copy.');
      setError('');
    } catch (duplicateError) {
      setError(errorMessage(duplicateError, 'Unable to duplicate this profile.'));
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    try {
      await deleteStandardProfile(selected.standardId);
      await refreshProfiles();
      setSelectedId('');
      setConfirmDelete(false);
      setComparison(null);
      setMessage('Personal Standard Profile deleted from this browser.');
      setError('');
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'Unable to delete this profile.'));
    }
  };

  const handleApprovalToggle = async () => {
    if (!selected) return;
    try {
      await saveStandardProfile({
        ...selected,
        approvalStatus: selected.approvalStatus === 'approved' ? 'draft' : 'approved',
        updatedAt: new Date().toISOString(),
      });
      await refreshProfiles();
      setMessage('Personal approval status updated. This does not publish an official standard.');
      setError('');
    } catch (approvalError) {
      setError(errorMessage(approvalError, 'Unable to update approval status.'));
    }
  };

  const handleExport = () => {
    if (!selected) return;
    downloadText(
      `${safeFileName(selected.standardName)}.json`,
      exportStandardProfile(selected),
      'application/json;charset=utf-8',
    );
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setMessage('');
    try {
      if (file.size > MAX_PROFILE_IMPORT_BYTES) throw new Error('Profile import exceeds the 5 MB limit.');
      const profile = importStandardProfile(await file.text());
      const existing = profiles.some((item) => item.standardId === profile.standardId);
      const imported = existing
        ? { ...profile, standardId: createId(), standardName: `${profile.standardName} (imported)` }
        : profile;
      await saveStandardProfile(imported);
      await refreshProfiles();
      setSelectedId(imported.standardId);
      setMessage(existing
        ? 'Imported as a new personal copy because this Standard ID already exists.'
        : 'Personal Standard Profile imported.');
    } catch (importError) {
      setError(errorMessage(importError, 'Unable to import this profile.'));
    }
  };

  const handleCompare = async () => {
    if (!selected || !selectedSource || !currentSourceAvailable) return;
    setComparing(true);
    setError('');
    setComparison(null);
    try {
      const response = await fetch(templateUrl(selectedSource.filename));
      if (!response.ok) throw new Error(`Current template request failed (${response.status}).`);
      const currentJobs = extractStandardProfileJobs(await response.json());
      const result = compareStandardProfileJobs(selected.jobs, currentJobs);
      if (!result.jobOverview) throw new Error('Job coverage was not returned by the comparison engine.');
      setComparison({
        rows: result.rows.filter((row) => row.differenceType !== 'Matched'),
        summary: result.summary,
        jobOverview: result.jobOverview,
      });
    } catch (compareError) {
      setError(errorMessage(compareError, 'Unable to compare this profile with its current template.'));
    } finally {
      setComparing(false);
    }
  };

  const beginEdit = () => {
    if (!selected) return;
    setEditName(selected.standardName);
    setEditService(selected.serviceType);
    setEditDescription(selected.description);
    setEditVersion(selected.standardVersion);
    setEditing(true);
  };

  const toggleSort = (key: SortKey) => {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortButton = (label: string, key: SortKey) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      aria-label={`Sort by ${label}`}
      className="inline-flex items-center gap-1 whitespace-nowrap text-left hover:text-foreground"
    >
      {label}<ArrowDownUp aria-hidden="true" className="size-3" />
    </button>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Configuration / Standards"
        title="Standard Profile Library"
        description="Extract technical snapshots from the shared template catalog and manage personal standards stored only in this browser."
      />

      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="flex flex-col gap-1 p-3 text-xs sm:p-4">
          <p className="font-semibold text-foreground">Personal data — local to this browser</p>
          <p className="text-muted-foreground">
            Profile sets are stored in IndexedDB on this device. They do not modify templates or the official catalog and are not synchronized to other users.
          </p>
        </CardContent>
      </Card>

      <Card className="border-border/80">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Extract from Templates</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground xl:col-span-2">
            Shared template
            <select
              aria-label="Source template"
              value={selectedTemplate}
              onChange={(event) => setSelectedTemplate(event.target.value)}
              className="h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              {availableEntries.map((entry) => (
                <option key={entry.filename} value={entry.filename}>
                  {entry.displayName} — {entry.filename}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Standard Name
            <Input aria-label="Standard Name" value={standardName} onChange={(event) => setStandardName(event.target.value)} maxLength={200} />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Service Type
            <Input aria-label="Service Type" value={serviceType} onChange={(event) => setServiceType(event.target.value)} maxLength={120} />
          </label>
          <div className="flex items-end">
            <Button type="button" onClick={handleExtract} disabled={!availableEntries.length || loading} className="w-full">
              <Plus aria-hidden="true" className="mr-2 size-4" /> Create Personal Profile
            </Button>
          </div>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground sm:col-span-2 xl:col-span-4">
            Description
            <Input aria-label="Profile description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} />
          </label>
          {!availableEntries.length && (
            <p className="text-xs text-amber-700 dark:text-amber-300 sm:col-span-2 xl:col-span-5">
              No valid, enabled templates are available in the shared catalog.
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/80">
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="relative min-w-0 flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search standard profiles" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, service type, source, revision..." className="pl-9" />
            </div>
            <div className="flex flex-wrap gap-2">
              <FilterSelect
                label="Service type"
                value={serviceFilter}
                onChange={setServiceFilter}
                options={[['all', 'All services'], ...serviceTypes.map((type) => [type, type] as [string, string])]}
              />
              <FilterSelect
                label="Approval"
                value={approvalFilter}
                onChange={setApprovalFilter}
                options={[['all', 'All statuses'], ['draft', 'Draft'], ['approved', 'Approved']]}
              />
              <FilterSelect
                label="Source status"
                value={sourceFilter}
                onChange={setSourceFilter}
                options={[
                  ['all', 'All source states'],
                  ['current', 'Current'],
                  ['source-updated', 'Source Updated'],
                  ['source-renamed', 'Source Renamed'],
                  ['source-missing', 'Source Missing'],
                  ['source-ambiguous', 'Source Match Ambiguous'],
                  ['source-unavailable', 'Source Unavailable'],
                ]}
              />
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input px-3 text-xs font-medium text-foreground hover:bg-muted">
                <FileUp aria-hidden="true" className="size-4" />
                Import JSON
                <input type="file" accept=".json,application/json" aria-label="Import profile JSON" className="sr-only" onChange={handleImport} />
              </label>
            </div>
          </div>
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {loading ? 'Loading local profile sets…' : `Showing ${visibleProfiles.length} of ${profiles.length} personal profile sets.`}
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{message}</p>}
        </CardContent>
      </Card>

      <div className="overflow-hidden rounded-lg border border-border/80 bg-card/60">
        <div className="engineering-scrollbar max-h-[34rem] overflow-auto">
          <table className="min-w-[900px] w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-muted/95 text-xs text-muted-foreground backdrop-blur">
              <tr>
                <th className="min-w-52 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">{sortButton('Standard Name', 'standardName')}</div></th>
                <th className="min-w-36 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">{sortButton('Service Type', 'serviceType')}</div></th>
                <th className="min-w-32 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">Source Template</div></th>
                <th className="min-w-36 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">{sortButton('Source Status', 'source')}</div></th>
                <th className="min-w-28 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">{sortButton('Approval', 'approvalStatus')}</div></th>
                <th className="min-w-36 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">{sortButton('Updated', 'updatedAt')}</div></th>
                <th className="min-w-24 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">Jobs</div></th>
                <th className="min-w-28 border-b border-border p-3"><div className="resize-x overflow-auto whitespace-nowrap">Details</div></th>
              </tr>
            </thead>
            <tbody>
              {visibleProfiles.map((profile) => {
                const drift = detectTemplateDrift(profile, entries);
                return (
                  <tr key={profile.standardId} className={`border-b border-border/60 ${selectedId === profile.standardId ? 'bg-primary/10' : 'odd:bg-muted/20'}`}>
                    <td className="p-3 font-medium text-foreground">{profile.standardName}</td>
                    <td className="p-3">{profile.serviceType || '—'}</td>
                    <td className="p-3 font-mono text-xs">{profile.templateSource.filename}</td>
                    <td className="p-3"><StatusBadge status={drift.status} label={getDriftLabel(drift.status)} /></td>
                    <td className="p-3"><Badge variant={profile.approvalStatus === 'approved' ? 'secondary' : 'outline'}>{profile.approvalStatus}</Badge></td>
                    <td className="p-3 text-xs text-muted-foreground">{new Date(profile.updatedAt).toLocaleString()}</td>
                    <td className="p-3 tabular-nums">{profile.jobs.length}</td>
                    <td className="p-3">
                      <Button type="button" size="sm" variant="outline" aria-label={`View ${profile.standardName}`} onClick={() => { setSelectedId(profile.standardId); setEditing(false); setComparison(null); setConfirmDelete(false); }}>
                        View Details
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {!loading && visibleProfiles.length === 0 && (
                <tr><td colSpan={8} className="h-28 text-center text-sm text-muted-foreground">No personal profile sets match the current filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && selectedDrift && (
        <Card className="border-border/80" aria-labelledby="profile-detail-title">
          <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle id="profile-detail-title" className="text-lg">{selected.standardName}</CardTitle>
              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                {selected.standardId} · {selected.templateSource.filename}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <StatusBadge status={selectedDrift.status} label={getDriftLabel(selectedDrift.status)} />
                <Badge variant={selected.approvalStatus === 'approved' ? 'secondary' : 'outline'}>
                  Personal {selected.approvalStatus}
                </Badge>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={handleExport}><Download aria-hidden="true" className="mr-1.5 size-4" /> Export JSON</Button>
              <Button type="button" size="sm" variant="outline" onClick={handleDuplicate}>Duplicate</Button>
              <Button type="button" size="sm" variant="outline" onClick={handleApprovalToggle}>{selected.approvalStatus === 'approved' ? 'Return to Draft' : 'Mark Personal Approved'}</Button>
              <Button type="button" size="sm" variant="outline" onClick={beginEdit}>Edit Details</Button>
              <Button type="button" size="sm" variant="destructive" onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden="true" className="mr-1.5 size-4" /> Delete</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {confirmDelete && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <span>Delete this profile set from this browser? This does not affect its source template.</span>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDelete(false)}>Cancel</Button>
                  <Button type="button" size="sm" variant="destructive" onClick={handleDelete}>Confirm Delete</Button>
                </div>
              </div>
            )}
            {editing && (
              <div className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs text-muted-foreground">Standard Name<Input aria-label="Edit Standard Name" value={editName} onChange={(event) => setEditName(event.target.value)} /></label>
                <label className="grid gap-1 text-xs text-muted-foreground">Service Type<Input aria-label="Edit Service Type" value={editService} onChange={(event) => setEditService(event.target.value)} /></label>
                <label className="grid gap-1 text-xs text-muted-foreground">Standard Version<Input aria-label="Edit Standard Version" value={editVersion} onChange={(event) => setEditVersion(event.target.value)} /></label>
                <label className="grid gap-1 text-xs text-muted-foreground sm:col-span-2">Description<Input aria-label="Edit Description" value={editDescription} onChange={(event) => setEditDescription(event.target.value)} /></label>
                <div className="flex gap-2 sm:col-span-2">
                  <Button type="button" size="sm" onClick={handleSaveEdit} disabled={!editName.trim() || !editVersion.trim()}>Save Changes</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
                </div>
              </div>
            )}
            <dl className="grid gap-3 border-b border-border/70 pb-4 sm:grid-cols-2 xl:grid-cols-4">
              <Detail label="Service Type" value={selected.serviceType || '—'} />
              <Detail label="Standard Version" value={selected.standardVersion} />
              <Detail label="Source Revision" value={`r${selected.templateSource.templateRevision}`} />
              <Detail label="Source Content Hash" value={selected.templateSource.contentHash} mono />
              <Detail label="Created At" value={new Date(selected.createdAt).toLocaleString()} />
              <Detail label="Updated At" value={new Date(selected.updatedAt).toLocaleString()} />
              <Detail label="Description" value={selected.description || '—'} />
            </dl>

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Comparison with Source Template</h3>
                  <p className="text-xs text-muted-foreground">
                    The saved snapshot is never replaced automatically. Create a separate set to adopt updated source data.
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" disabled={!currentSourceAvailable || comparing} onClick={handleCompare}>
                  {comparing ? 'Comparing…' : 'Compare with Current Source'}
                </Button>
              </div>
              {selectedDrift.status === 'source-missing' && <p className="text-sm text-amber-700 dark:text-amber-300">The source file is no longer present in the shared catalog. This personal snapshot is retained.</p>}
              {selectedDrift.status === 'source-ambiguous' && <p className="text-sm text-amber-700 dark:text-amber-300">More than one current template has the same content hash; choose a source explicitly before comparing.</p>}
              {comparison && (
                <div className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    <Metric label="Job Coverage" value={comparison.jobOverview.comparisonCoverage} suffix="%" />
                    <Metric label="Paired Jobs" value={comparison.jobOverview.pairedJobs} />
                    <Metric label="Unmatched Source" value={comparison.jobOverview.unmatchedSourceJobs} />
                    <Metric label="Unmatched Template" value={comparison.jobOverview.unmatchedReferenceJobs} />
                    <Metric label="Ambiguous Jobs" value={comparison.jobOverview.ambiguousJobs} />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
                    <Metric label="Total Compared" value={comparison.summary.totalCompared} />
                    <Metric label="Matched" value={comparison.summary.Matched} />
                    <Metric label="Modified" value={comparison.summary.Modified} />
                    <Metric label="Added" value={comparison.summary.Added} />
                    <Metric label="Removed" value={comparison.summary.Removed} />
                    <Metric label="Type Changed" value={comparison.summary['Type Changed']} />
                  </div>
                  <p aria-live="polite" className="text-xs text-muted-foreground">
                    {comparison.rows.length === 0 && comparison.jobOverview.comparisonCoverage === 100
                      ? 'All Jobs are paired and the extracted profile structure is identical to the current source.'
                      : comparison.rows.length === 0
                        ? 'No differences were found in paired Jobs, but the Job comparison is incomplete.'
                        : `Showing ${Math.min(comparison.rows.length, 100)} of ${comparison.rows.length} non-matching extracted values.`}
                  </p>
                  {comparison.jobOverview.entries.some((entry) => entry.status !== 'paired') && (
                    <ul className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-800 dark:text-amber-200">
                      {comparison.jobOverview.entries
                        .filter((entry) => entry.status !== 'paired')
                        .map((entry) => (
                          <li key={entry.id}>
                            {entry.status}: {entry.sourceName ?? '—'} ↔ {entry.referenceName ?? '—'}
                          </li>
                        ))}
                    </ul>
                  )}
                  {comparison.rows.length > 0 && (
                    <div className="engineering-scrollbar max-h-80 overflow-auto rounded-md border border-border/80">
                      <table className="min-w-[760px] w-full text-left text-xs">
                        <thead className="sticky top-0 bg-muted text-muted-foreground"><tr><th className="p-2">Job</th><th className="p-2">JSON Path</th><th className="p-2">Difference</th><th className="p-2">Personal Snapshot</th><th className="p-2">Current Template</th></tr></thead>
                        <tbody>{comparison.rows.slice(0, 100).map((row) => (
                          <tr key={row.id} className="border-t border-border/60">
                            <td className="p-2">{row.jobIdentifier ?? '—'}</td>
                            <td className="max-w-72 break-all p-2 font-mono">{row.path}</td>
                            <td className="p-2">{row.differenceType}</td>
                            <td className="max-w-64 break-all p-2 font-mono">{formatComparisonValue(row.sourcePresent, row.sourceValue)}</td>
                            <td className="max-w-64 break-all p-2 font-mono">{formatComparisonValue(row.referencePresent, row.referenceValue)}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="font-semibold">Jobs, Tracks and Variants</h3>
              {selected.jobs.map((job) => <JobDetail key={job.id} job={job} />)}
            </section>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function JobDetail({ job }: { job: StandardProfileJob }) {
  return (
    <details className="group rounded-lg border border-border/80 bg-background/40" open={job.index === 0}>
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-3">
        <span className="font-medium">Job {job.index + 1} · {displayField(job.name)} · {displayField(job.templateName)}</span>
        <span className="flex flex-wrap gap-1.5">
          {job.codecs.map((codec) => <Badge key={codec} variant="outline">{codec}</Badge>)}
          <Badge variant="secondary">{job.videoTracks.length} video / {job.audioTracks.length} audio tracks</Badge>
        </span>
      </summary>
      <div className="space-y-4 border-t border-border/70 p-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Detail label="Job Name" value={displayField(job.name)} />
          <Detail label="Template Name" value={displayField(job.templateName)} />
          <Detail label="DRM Enabled" value={displayField(job.drmEnabled)} />
        </div>
        {job.extractionWarnings.map((warning) => <p key={warning} className="text-xs text-amber-700 dark:text-amber-300">{warning}</p>)}
        {job.videoTracks.map((track) => (
          <div key={track.id} className="space-y-2 rounded-md border border-border/60 p-3">
            <h4 className="text-sm font-semibold">Video Track {track.index + 1}</h4>
            <ParameterGrid parameters={track.parameters} />
            {track.variants.map((variant) => (
              <div key={variant.id} className="space-y-2 rounded-md bg-muted/30 p-3">
                <h5 className="text-xs font-semibold">Variant {variant.index}</h5>
                <ParameterGrid parameters={variant.parameters} />
              </div>
            ))}
          </div>
        ))}
        {job.audioTracks.map((track) => (
          <div key={track.id} className="space-y-2 rounded-md border border-border/60 p-3">
            <h4 className="text-sm font-semibold">Audio Track {track.index + 1}</h4>
            <ParameterGrid parameters={track.parameters} />
            {track.variants.map((variant) => (
              <div key={variant.id} className="space-y-2 rounded-md bg-muted/30 p-3">
                <h5 className="text-xs font-semibold">Audio Variant {variant.index}</h5>
                <ParameterGrid parameters={variant.parameters} />
              </div>
            ))}
          </div>
        ))}
        {job.profiles.map((profile) => (
          <div key={profile.id} className="space-y-2 rounded-md border border-border/60 p-3">
            <h4 className="text-sm font-semibold">Output Profile {profile.index + 1}</h4>
            <ParameterGrid parameters={profile.parameters} />
            <p className="text-xs text-muted-foreground">
              Video mappings: {profile.videoMappings.map((mapping) => `${displayField(mapping.trackIndex)} / variant ${displayField(mapping.variantIndex)}`).join(', ') || 'None'}
              {' · '}Audio mappings: {profile.audioMappings.map((mapping) => `${displayField(mapping.trackIndex)} / variant ${displayField(mapping.variantIndex)}`).join(', ') || 'None'}
            </p>
          </div>
        ))}
      </div>
    </details>
  );
}

function ParameterGrid({ parameters }: { parameters: TechnicalParameters }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
      {Object.entries(parameters).map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-[11px] text-muted-foreground">{parameterLabel(name)}</dt>
          <dd className="mt-0.5 break-all font-mono text-xs text-foreground">{displayField(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-1 break-all text-sm text-foreground ${mono ? 'font-mono text-xs' : ''}`}>{value}</dd>
    </div>
  );
}

function Metric({ label, value, suffix = '' }: { label: string; value: number; suffix?: string }) {
  return (
    <div className="rounded-md border border-border/70 bg-background p-2">
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value.toLocaleString()}{suffix}</p>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="grid gap-1 text-[10px] font-medium text-muted-foreground">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-9 min-w-32 rounded-md border border-input bg-background px-2 text-xs text-foreground">
        {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
      </select>
    </label>
  );
}

function StatusBadge({ status, label }: { status: string; label: string }) {
  const variant = status === 'current' ? 'secondary' : status === 'source-updated' || status === 'source-missing' ? 'destructive' : 'outline';
  return <Badge variant={variant}>{label}</Badge>;
}

function displayField(field: ProfileField): string {
  if (field.status === 'missing') return 'Missing';
  if (field.status === 'not-applicable') return 'Not Applicable';
  if (field.status === 'unknown') return `Unknown — ${field.reason}`;
  if (typeof field.value === 'string') return field.value;
  if (field.value === null) return 'null';
  if (typeof field.value === 'object') return JSON.stringify(field.value);
  return String(field.value);
}

function parameterLabel(name: string): string {
  const labels: Record<string, string> = {
    codec: 'Codec',
    bitrate: 'Bitrate (source value)',
    rateControlMode: 'Rate Control Mode',
    rateControl: 'Rate Control',
    frameType: 'Frame Type',
    gopSize: 'GOP Size (source value)',
    frameRate: 'Frame Rate (source value)',
    frameRateNumerator: 'Frame Rate Numerator',
    frameRateDenominator: 'Frame Rate Denominator',
    resolution: 'Resolution / BaseRes',
    baseResolution: 'Base Resolution',
    width: 'Width',
    height: 'Height',
    bFrameMinimum: 'B-Frames Minimum',
    bFrameMaximum: 'B-Frames Maximum',
    bFrameHierarchical: 'B-Frames Hierarchical',
    videoQuality: 'Video Quality',
    cpuTuning: 'CPU Tuning',
    interlaceProgressive: 'Interlace / Progressive',
    logoEnabled: 'Logo Enabled',
    bitrateMode: 'Bitrate Mode',
    pid: 'PID',
    language: 'Audio Language',
    profileName: 'Profile Name',
    outputType: 'Output Type',
    disabled: 'Output Profile Disabled',
  };
  return labels[name] ?? name.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toLocaleUpperCase());
}

function formatComparisonValue(present: boolean, value: unknown): string {
  if (!present) return 'Missing';
  if (value === undefined) return 'undefined';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function compareProfiles(left: StandardProfileSet, right: StandardProfileSet, sort: SortState): number {
  const value = (profile: StandardProfileSet): string => {
    switch (sort.key) {
      case 'standardName': return profile.standardName;
      case 'serviceType': return profile.serviceType;
      case 'approvalStatus': return profile.approvalStatus;
      case 'updatedAt': return profile.updatedAt;
      case 'source': return profile.templateSource.filename;
    }
  };
  const result = value(left).localeCompare(value(right), undefined, { numeric: true, sensitivity: 'base' });
  return sort.direction === 'asc' ? result : -result;
}

function templateUrl(filename: string): string {
  return `/templates/${filename.split('/').map(encodeURIComponent).join('/')}`;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `standard-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function safeFileName(value: string): string {
  return value.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 120) || 'standard-profile';
}

function downloadText(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
