<?php
declare(strict_types=1);
namespace App\Mail;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;
class CareerNotification extends Mailable { use Queueable,SerializesModels; public function __construct(private readonly string $mailSubject,private readonly string $mailBody){} public function build():self{return $this->subject($this->mailSubject)->view('emails.careers-notification')->with(['body'=>$this->mailBody]);} }
