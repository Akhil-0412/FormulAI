import PageHeader from "../components/PageHeader";
import { EmptyState } from "../components/ui/Primitives";
import { RECENT_RESULTS, HISTORICAL_SEASONS } from './data';
import { RaceResultBlock } from './RaceResultBlock';
import HistoricalResultsToggle from './HistoricalResultsToggle';

export default function ResultsPage() {
    return (
        <div className="max-w-6xl mx-auto">
            <PageHeader title="Race results" lead="The top three from selected races, 2018 to 2026." />

            {RECENT_RESULTS.length > 0 ? (
                RECENT_RESULTS.map((result) => <RaceResultBlock key={result.race} result={result} />)
            ) : (
                <EmptyState message="No results yet for the 2026 season." />
            )}

            <HistoricalResultsToggle historicalSeasons={HISTORICAL_SEASONS} />
        </div>
    );
}
