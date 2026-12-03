'use client';
import { useState, useMemo } from 'react';
import {
    ColumnDef,
    useReactTable,
    getCoreRowModel,
    getSortedRowModel,
    getFilteredRowModel,
    flexRender,
    Column,
    SortingState,
    ColumnFiltersState,
    ColumnResizeMode,
} from '@tanstack/react-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from '@/components/page-header';
import { FileJson2 } from 'lucide-react';


// Helper function to safely get nested properties
const get = (obj: any, path: string, defaultValue: any = '') => {
    if (!obj || typeof path !== 'string') return defaultValue;
    const keys = path.replace(/\.([0-9]+)/g, '[$1]').replace(/\[/g, '.').replace(/\]/g, '').split('.');
    let result = obj;
    for (const key of keys) {
        if (result === null || result === undefined) {
            return defaultValue;
        }
        result = result[key];
    }
    return result === undefined || result === null ? defaultValue : result;
};

// Data type for a table row
type Profile = {
    file: string;
    job_name: string;
    profile: number;
    variantIdx: any;
    baseRes: string;
    codec: string;
    bitrate: string;
    fps: string;
    gop: string;
    frame_type: string;
    quality: string;
    enabled_logos_variant: string;
    enabled_logos_track: string;
    output: string;
};

// Filter component for each column
function Filter({ column }: { column: Column<any, unknown> }) {
  const columnFilterValue = column.getFilterValue();
  return (
    <Input
      type="text"
      value={(columnFilterValue ?? '') as string}
      onChange={e => column.setFilterValue(e.target.value)}
      aria-label={`Filter ${column.id}`}
      placeholder="Filter"
      className="h-8 min-w-[6.5rem] w-full px-2 text-xs"
      onClick={(e) => e.stopPropagation()} // Prevent sorting when clicking on the filter input
    />
  );
}

export default function AuditProfilePage() {
    const [data, setData] = useState<Profile[]>([]);
    const [fileName, setFileName] = useState('');
    const [debugMessage, setDebugMessage] = useState('');
    const [sorting, setSorting] = useState<SortingState>([]);
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
     const [columnResizeMode, setColumnResizeMode] = useState<ColumnResizeMode>('onChange');


    const columns = useMemo<ColumnDef<Profile>[]>(() => [
        { accessorKey: 'file', header: 'File', size: 180, minSize: 160 },
        { accessorKey: 'job_name', header: 'Job Name', size: 190, minSize: 175 },
        { accessorKey: 'profile', header: 'Profile', size: 90, minSize: 80 },
        { accessorKey: 'variantIdx', header: 'Variant Index', size: 110, minSize: 100 },
        { accessorKey: 'baseRes', header: 'Base Resolution', size: 130, minSize: 120 },
        { accessorKey: 'codec', header: 'Codec', size: 100, minSize: 95 },
        { accessorKey: 'bitrate', header: 'Bitrate (Mbps)', size: 115, minSize: 105 },
        { accessorKey: 'fps', header: 'Frame Rate', size: 110, minSize: 100 },
        { accessorKey: 'gop', header: 'GOP', size: 90, minSize: 85 },
        { accessorKey: 'frame_type', header: 'Frame Type', size: 120, minSize: 110 },
        { accessorKey: 'quality', header: 'Quality / CPU Tuning', size: 180, minSize: 170 },
        { accessorKey: 'enabled_logos_variant', header: 'Enabled Logos (Variant)', size: 260, minSize: 240 },
        { accessorKey: 'enabled_logos_track', header: 'Enabled Logos (Track)', size: 260, minSize: 240 },
        { accessorKey: 'output', header: 'Output', size: 320, minSize: 280 },
    ], []);

    const table = useReactTable({
        data,
        columns,
        columnResizeMode,
        state: {
            sorting,
            columnFilters,
        },
        onSortingChange: setSorting,
        onColumnFiltersChange: setColumnFilters,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    });

    // --- Data Handling Functions ---
    const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setFileName(file.name);
            const reader = new FileReader();
            reader.onload = (e) => {
                const content = e.target?.result as string;
                try {
                    const jsonData = JSON.parse(content);
                    const extractedProfiles = extractProfiles(jsonData, file.name);
                    setData(extractedProfiles);
                    if (extractedProfiles.length > 0) {
                        setDebugMessage('File parsed and profile, variant, logo, and output fields were mapped.');
                    } else {
                        setDebugMessage('No supported profiles were found in this file.');
                    }
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
                    setDebugMessage(`Error: ${errorMessage}`);
                    alert('Invalid or unsupported JSON file structure');
                    setData([]);
                }
            };
            reader.readAsText(file);
        }
    };

    const extractProfiles = (jsonData: any, fileName: string): Profile[] => {
        const data = Array.isArray(jsonData) ? jsonData[0] : jsonData;
        if (!data) return [];
        const videoTrack = get(data, 'Device.Template.Tracks.VideoTracks.0', {});
        const allVariants = get(videoTrack, 'Variants', []);
        const trackLogos = get(videoTrack, 'LogoInsertions', []);
        const formatConfigurations = get(data, 'Device.Template.FormatConfigurations', []);
        const muxerConfigObject = formatConfigurations.find((config: any) => get(config, 'Type') === 'Multi TS');
        const muxerProfiles = muxerConfigObject ? get(muxerConfigObject, 'TSMuxer.Profiles', []) : [];
        if (!Array.isArray(muxerProfiles) || muxerProfiles.length === 0) return [];

        return muxerProfiles.map((muxerProfile: any, index: number): Profile => {
            const variantIdx = get(muxerProfile, 'TracksMapping.VideoTrackList.0.VariantIdx', -1);
            const variant = variantIdx !== -1 && allVariants[variantIdx] ? allVariants[variantIdx] : {};
            const resolution = get(variant, 'FrameSizeParameters.Resolution', 'Custom');
            const width = get(variant, 'FrameSizeParameters.Width');
            const height = get(variant, 'FrameSizeParameters.Height');
            const baseRes = resolution === 'Custom' && width && height ? `${width}x${height}` : resolution;
            const bitrate = get(variant, 'Encoding.Bitrate', 0);
            const variantLogos = get(variant, 'LogoInsertions', []).filter((l: any) => get(l, 'Enable')).map((l: any) => `${get(l, 'FileName', 'N/A')} (${get(l, 'Top', 0)},${get(l, 'Left', 0)},${get(l, 'Size', 0)})`).join(' | ');
            const trackLogosStr = trackLogos.filter((l: any) => get(l, 'Enable')).map((l: any) => `${get(l, 'FileName', 'N/A')} (${get(l, 'Top', 0)},${get(l, 'Left', 0)},${get(l, 'Size', 0)})`).join(' | ');
            const outputUrl = get(data, `Outputs.0.${index}.Outputs.0.Url`, 'N/A');
            return {
                file: fileName, job_name: get(data, 'Name', 'N/A'), profile: index, variantIdx: variantIdx === -1 ? 'N/A' : variantIdx, baseRes: baseRes,
                codec: get(variant, 'Encoding.Codec', 'N/A'), bitrate: bitrate ? (bitrate / 1000000).toFixed(1) : 'N/A', fps: get(variant, 'FrameRateParameters.FrameRate', 'N/A'),
                gop: get(variant, 'Encoding.GopParameters.GopSize', 'N/A'), frame_type: get(variant, 'Encoding.FrameType', 'N/A'), quality: get(variant, 'VideoQuality.PremiumVideoQuality', 'N/A'),
                enabled_logos_variant: variantLogos || 'N/A', enabled_logos_track: trackLogosStr || 'N/A', output: outputUrl,
            };
        });
    };

    const downloadCSV = () => {
        if (data.length === 0) return;
        const headers = columns.map(c => c.header as string).join(',');
        const csv = data.map(row => 
            Object.values(row).map(value => {
                const strValue = String(value);
                return strValue.includes(',') || strValue.includes('"') ? `"${strValue.replace(/"/g, '""')}"` : strValue;
            }).join(',')
        ).join('\n');
        const blob = new Blob([`\uFEFF${headers}\n${csv}`], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.setAttribute('download', `${fileName.replace(/\.json|\./g, '')}_audit.csv`);
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
    };

    const clearTable = () => {
        setData([]); setFileName(''); setDebugMessage('');
        const fileInput = document.getElementById('file-upload') as HTMLInputElement;
        if(fileInput) fileInput.value = '';
    }

    return (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
            <PageHeader
                eyebrow="Configuration / Analysis"
                title="Audit Profile"
                description="Inspect video profiles, logos and output mappings from a JSON configuration."
            />

            <Card className="flex min-h-0 flex-1 flex-col">
                <CardHeader className="gap-3 p-3 sm:px-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                        <Input
                            id="file-upload"
                            type="file"
                            accept=".json"
                            aria-label="Upload JSON file for profile audit"
                            onChange={handleFileUpload}
                            className="h-9 w-full text-sm sm:max-w-sm"
                        />
                        <div className="flex flex-wrap gap-2">
                            <Button onClick={downloadCSV} disabled={table.getCoreRowModel().rows.length === 0} className="h-9">
                                Export CSV
                            </Button>
                            <Button onClick={clearTable} disabled={table.getCoreRowModel().rows.length === 0} variant="destructive" className="h-9">
                                Clear Table
                            </Button>
                        </div>
                    </div>
                    <div className="grid gap-1 text-[11px] leading-4 text-muted-foreground md:grid-cols-3 md:gap-3">
                        <p>Custom resolution uses the configured width × height.</p>
                        <p>Logos show filename and Top, Left, Size values.</p>
                        <p>Technical columns retain the existing order.</p>
                    </div>
                    {debugMessage && (
                        <p role="status" className={'text-xs font-medium ' + (data.length > 0 ? 'text-emerald-500' : 'text-amber-600 dark:text-amber-400')}>
                            {debugMessage}
                        </p>
                    )}
                </CardHeader>

                <CardContent className="flex min-h-0 flex-1 flex-col px-3 pb-3 sm:px-4">
                    <div className="engineering-scrollbar min-h-0 flex-1 overflow-auto rounded-md border border-border/80">
                        <Table
                            aria-label="Profile audit results"
                            containerClassName="overflow-visible"
                            style={{ tableLayout: 'fixed', width: table.getTotalSize() }}
                            className="table-fixed"
                        >
                            <TableHeader>
                                {table.getHeaderGroups().map(headerGroup => (
                                    <TableRow key={headerGroup.id} className="hover:bg-card">
                                        {headerGroup.headers.map(header => (
                                            <TableHead
                                                key={header.id}
                                                style={{ width: header.getSize() }}
                                                className="sticky top-0 z-20 h-auto border-r border-border/70 bg-card px-2 py-2 align-top last:border-r-0"
                                            >
                                                <div className="flex min-h-8 items-start gap-1">
                                                    <button
                                                        type="button"
                                                        disabled={!header.column.getCanSort()}
                                                        aria-label={`Sort by ${header.column.columnDef.header}`}
                                                        onClick={header.column.getToggleSortingHandler()}
                                                        className="min-w-0 flex-1 whitespace-normal break-words text-left text-xs font-semibold leading-4 text-foreground outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
                                                    >
                                                        {flexRender(header.column.columnDef.header, header.getContext())}
                                                    </button>
                                                    <span aria-hidden="true" className="shrink-0 text-[10px] text-primary">
                                                        {{ asc: '▲', desc: '▼' }[header.column.getIsSorted() as string] ?? ''}
                                                    </span>
                                                </div>
                                                {header.column.getCanFilter() && (
                                                    <div className="mt-2 min-w-0">
                                                        <Filter column={header.column} />
                                                    </div>
                                                )}
                                                <div
                                                    title={`Resize ${String(header.column.columnDef.header)} column`}
                                                    onMouseDown={header.getResizeHandler()}
                                                    onTouchStart={header.getResizeHandler()}
                                                    className={`resizer ${header.column.getIsResizing() ? 'isResizing' : ''}`}
                                                />
                                            </TableHead>
                                        ))}
                                    </TableRow>
                                ))}
                            </TableHeader>
                            <TableBody>
                                {table.getRowModel().rows.length ? (
                                    table.getRowModel().rows.map(row => (
                                        <TableRow key={row.id} data-state={row.getIsSelected() && 'selected'} className="odd:bg-muted/20">
                                            {row.getVisibleCells().map(cell => (
                                                <TableCell
                                                    key={cell.id}
                                                    style={{ width: cell.column.getSize() }}
                                                    className="border-r border-border/40 px-3 py-2 align-top font-mono text-xs leading-5 text-foreground last:border-r-0"
                                                >
                                                    <span className="break-words [overflow-wrap:anywhere]">
                                                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                                    </span>
                                                </TableCell>
                                            ))}
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={columns.length} className="p-0">
                                            <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                                                <FileJson2 aria-hidden="true" className="size-5 text-muted-foreground" />
                                                <p className="text-sm font-medium text-foreground">
                                                    {data.length === 0 ? 'No profile data loaded' : 'No rows match the current filters'}
                                                </p>
                                                {data.length === 0 && (
                                                    <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                                                        Upload a JSON file containing supported video profiles to populate this table.
                                                    </p>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>

                <CardFooter className="flex-shrink-0 justify-between py-2">
                    <div aria-live="polite" className="text-xs text-muted-foreground">
                        {table.getFilteredRowModel().rows.length} of {data.length} profiles shown
                    </div>
                </CardFooter>
            </Card>
        </div>
    );
}
