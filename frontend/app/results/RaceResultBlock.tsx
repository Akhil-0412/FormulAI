import Image from 'next/image';
import { TEAM_COLORS, TEAM_LOGOS } from '../constants/drivers';
import DriverAvatar from '../components/ui/DriverAvatar';
import { RaceResult, PodiumFinish, registryTeam } from './data';

const Team = ({ team }: { team: string }) => {
    const logo = TEAM_LOGOS[registryTeam(team)];
    return (
        <span className="flex items-center gap-2 text-[14px] text-fg-muted">
            <span className="w-1 h-4 shrink-0" style={{ backgroundColor: TEAM_COLORS[registryTeam(team)] }} aria-hidden />
            {logo && <Image src={logo} alt="" width={20} height={20} className="w-5 h-5 object-contain" unoptimized />}
            {team}
        </span>
    );
};

const Position = ({ finish, className }: { finish: PodiumFinish; className: string }) => (
    <span className={`font-display font-extrabold leading-none num ${className}`}>
        <span className="sr-only">Position </span>{finish.pos}
    </span>
);

export const RaceResultBlock = ({
    result,
    isHistorical = false,
}: {
    result: RaceResult,
    isHistorical?: boolean,
}) => {
    const [winner, ...others] = result.podium;
    const Heading = isHistorical ? 'h3' : 'h2';

    return (
        <article className="rise border-t border-line py-8 lg:py-10">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                <div>
                    <Heading className={isHistorical ? 'h-card' : 'h-section'}>{result.race}</Heading>
                    <p className="mt-2 text-[14px] text-fg-muted">{result.date} · {result.location}</p>
                </div>
                {/* No classification view exists yet, so the button says so. */}
                <button type="button" disabled className="min-h-11 text-[14px] text-fg-subtle cursor-not-allowed">
                    Full classification not available yet
                </button>
            </div>

            <ol className="mt-4 grid gap-x-10 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:items-center">
                <li className="flex flex-col sm:flex-row items-start sm:items-center gap-x-6 gap-y-4 py-4">
                    <DriverAvatar driverKey={winner.driver.split(' ').pop()!} size={isHistorical ? 136 : 176} />
                    <div className="min-w-0 flex items-start gap-4 sm:block">
                        <Position finish={winner} className="block text-[72px]" />
                        <div className="min-w-0">
                        <p className={`mt-1 mb-3 font-display font-extrabold uppercase leading-[0.9] ${isHistorical ? 'text-[36px]' : 'text-[44px] lg:text-[60px]'}`}>
                            {winner.driver}
                        </p>
                        <Team team={winner.team} />
                        </div>
                    </div>
                </li>
                <li>
                    <ol className="divide-y divide-line border-t border-line md:border-t-0">
                        {others.map((p) => (
                            <li key={p.pos} className="flex items-center gap-4 py-4">
                                <Position finish={p} className="w-6 text-[36px] text-fg-muted" />
                                <DriverAvatar driverKey={p.driver.split(' ').pop()!} size={64} />
                                <div className="min-w-0">
                                    <p className="h-card mb-1.5">{p.driver}</p>
                                    <Team team={p.team} />
                                </div>
                            </li>
                        ))}
                    </ol>
                </li>
            </ol>
        </article>
    );
};
