<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Domain\P2P\Express\P2PExpressQuoteService;
use Illuminate\Console\Command;

class ExpireP2PExpressQuotes extends Command
{
    protected $signature = 'p2p-express:expire-quotes {--limit=500}';

    protected $description = 'Release expired P2P Express quote reservations.';

    public function handle(P2PExpressQuoteService $quotes): int
    {
        $expired = $quotes->expireDueQuotes((int) $this->option('limit'));
        $this->info("Expired {$expired} Express quote(s).");

        return self::SUCCESS;
    }
}
