<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Domain\P2P\BlockTrade\BlockTradeService;
use Illuminate\Console\Command;

class ExpireBlockTradeQuotes extends Command
{
    protected $signature = 'block-trade:expire-quotes {--limit=500}';

    protected $description = 'Expire Block Trade RFQs and release quote reservations';

    public function handle(BlockTradeService $blockTrade): int
    {
        $expired = $blockTrade->expireDue((int) $this->option('limit'));
        $this->info("Expired {$expired} Block Trade quotes and released their reservations.");

        return self::SUCCESS;
    }
}
