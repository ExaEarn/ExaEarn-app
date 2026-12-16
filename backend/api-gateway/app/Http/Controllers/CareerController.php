<?php

declare(strict_types=1);
namespace App\Http\Controllers;

use App\Jobs\SendCareerEmail;
use App\Jobs\SendCareerTalentEmail;
use App\Jobs\ScanCareerDocument;
use App\Models\CareerApplication;
use App\Models\CareerDepartment;
use App\Models\CareerDocument;
use App\Models\CareerEmailTemplate;
use App\Models\CareerEvaluation;
use App\Models\CareerInterview;
use App\Models\CareerInternalNote;
use App\Models\CareerJob;
use App\Models\CareerTalentProfile;
use App\Services\AdminAuditService;
use App\Services\CareerDocumentService;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class CareerController extends Controller
{
    public function __construct(private readonly CareerDocumentService $documents, private readonly AdminAuditService $audit) {}

    public function publicJobs(): JsonResponse
    {
        $jobs = CareerJob::query()->with('department:id,name')->where('status','published')->where(fn($q)=>$q->whereNull('closes_at')->orWhere('closes_at','>',now()))->orderByDesc('published_at')->get(['id','job_uuid','department_id','slug','title','location','work_type','employment_type','summary','description','requirements','screening_questions','published_at']);
        return response()->json(['data'=>['jobs'=>$jobs->map(fn($job)=>array_merge($job->toArray(),['department'=>$job->department?->name]))]]);
    }

    public function publicDepartments(): JsonResponse
    {
        return response()->json(['data'=>CareerDepartment::query()->where('is_active',true)->orderBy('sort_order')->orderBy('name')->get(['id','name','slug','description'])]);
    }

    public function publicJob(string $slug): JsonResponse
    {
        $job = CareerJob::query()->with('department:id,name')->where('slug',$slug)->where('status','published')->where(fn($q)=>$q->whereNull('closes_at')->orWhere('closes_at','>',now()))->firstOrFail();
        return response()->json(['data'=>['job'=>array_merge($job->toArray(),['department'=>$job->department?->name,'questions'=>$job->screening_questions ?? []])]]);
    }

    public function apply(Request $request, string $slug): JsonResponse
    {
        $job = CareerJob::query()->where('slug',$slug)->where('status','published')->where(fn($q)=>$q->whereNull('closes_at')->orWhere('closes_at','>',now()))->firstOrFail();
        $payload = $request->validate([
            'full_name'=>['required','string','min:2','max:120'],'email'=>['required','email:rfc','max:254'],'phone'=>['nullable','string','max:40'],
            'cover_letter'=>['nullable','string','max:12000'],'experience'=>['nullable','string','max:10000'],'linkedin_url'=>['nullable','url:https','max:500'],
            'github_url'=>['nullable','url:https','max:500'],'portfolio_url'=>['nullable','url:https','max:500'],'screening_answers'=>['nullable','array','max:30'],
            'screening_answers.*'=>['nullable','string','max:3000'],'privacy_consent'=>['required','accepted'],
            'cv'=>['required','file','mimes:pdf,doc,docx','max:10240'],'company'=>['sometimes','prohibited'],
        ]);
        $email = mb_strtolower(trim($payload['email'])); $hash = $this->blindIndex('email:'.$email); $nameHash=$this->blindIndex('name:'.mb_strtolower(trim(preg_replace('/\s+/u',' ',$payload['full_name']))));
        $questions = collect((array)$job->screening_questions);
        foreach ($questions as $question) if (($question['required'] ?? false) && empty($payload['screening_answers'][$question['id']] ?? null)) return response()->json(['message'=>'Please answer all required screening questions.'],422);
        $withdrawalToken=Str::random(64);
        try {
            $application = DB::transaction(function() use ($payload,$email,$hash,$nameHash,$job,$withdrawalToken): ?CareerApplication {
                $lockId=(int)hexdec(substr(hash('sha256',$job->id.':'.$hash),0,7));
                DB::select('SELECT pg_advisory_xact_lock(?)',[$lockId]);
                if(CareerApplication::query()->where('job_id',$job->id)->where('email_hash',$hash)->whereNull('deleted_at')->where('created_at','>=',now()->subDays(45))->exists())return null;
                $application = CareerApplication::query()->create([
                    'application_uuid'=>(string)Str::uuid(),'reference'=>'EXC-'.Str::upper(Str::random(10)),'withdrawal_token_hash'=>hash('sha256',$withdrawalToken),'withdrawal_token_encrypted'=>Crypt::encryptString($withdrawalToken),'job_id'=>$job->id,
                    'full_name_encrypted'=>Crypt::encryptString(trim(strip_tags($payload['full_name']))),'name_hash'=>$nameHash,'email_hash'=>$hash,'email_encrypted'=>Crypt::encryptString($email),
                    'phone_encrypted'=>isset($payload['phone'])?Crypt::encryptString($payload['phone']):null,'cover_letter_encrypted'=>isset($payload['cover_letter'])?Crypt::encryptString($payload['cover_letter']):null,
                    'experience_encrypted'=>isset($payload['experience'])?Crypt::encryptString($payload['experience']):null,
                    'linkedin_encrypted'=>isset($payload['linkedin_url'])?Crypt::encryptString($payload['linkedin_url']):null,'github_encrypted'=>isset($payload['github_url'])?Crypt::encryptString($payload['github_url']):null,
                    'portfolio_encrypted'=>isset($payload['portfolio_url'])?Crypt::encryptString($payload['portfolio_url']):null,
                    'screening_answers_encrypted'=>isset($payload['screening_answers'])?Crypt::encryptString(json_encode($payload['screening_answers'],JSON_THROW_ON_ERROR)):null,
                    'privacy_consent'=>true,'privacy_version'=>config('careers.privacy_version'),'consented_at'=>now(),'status'=>'submitted','status_changed_at'=>now(),
                ]);
                $document=$this->documents->store($payload['cv'],['application_id'=>$application->id,'talent_profile_id'=>null]);
                if (config('listing.malware_scanner_connected', false)) ScanCareerDocument::dispatch($document->id)->afterCommit();
                return $application;
            });
        } catch (QueryException $e) { if (str_contains($e->getMessage(),'career_applications_job_id_email_hash')) return response()->json(['message'=>'An application from this email for this role was already received recently.'],409); throw $e; }
        if(!$application)return response()->json(['message'=>'An application from this email for this role was already received recently. Use your existing reference to contact recruitment.'],409);
        SendCareerEmail::dispatch($application->id,'application_confirmation','application-'.$application->id)->afterCommit();
        return response()->json(['data'=>['reference'=>$application->reference,'status'=>'submitted','document_status'=>'quarantined','withdrawal_token'=>$withdrawalToken] ],202);
    }

    public function registerTalent(Request $request): JsonResponse
    {
        $payload=$request->validate(['full_name'=>['required','string','min:2','max:120'],'email'=>['required','email:rfc','max:254'],'department'=>['nullable','string','max:100'],'linkedin_url'=>['nullable','url:https','max:500'],'portfolio_url'=>['nullable','url:https','max:500'],'consent'=>['required','accepted'],'cv'=>['nullable','file','mimes:pdf,doc,docx','max:10240'],'company'=>['sometimes','prohibited']]);
        $email=mb_strtolower(trim($payload['email']));$hash=$this->blindIndex('email:'.$email);$token=Str::random(64);
        $profile=CareerTalentProfile::query()->where('email_hash',$hash)->first();
        if($profile){$profile->update(['full_name_encrypted'=>Crypt::encryptString(trim(strip_tags($payload['full_name']))),'email_encrypted'=>Crypt::encryptString($email),'department_encrypted'=>isset($payload['department'])?Crypt::encryptString($payload['department']):null,'linkedin_encrypted'=>isset($payload['linkedin_url'])?Crypt::encryptString($payload['linkedin_url']):null,'portfolio_encrypted'=>isset($payload['portfolio_url'])?Crypt::encryptString($payload['portfolio_url']):null,'communication_consent'=>true,'consented_at'=>now(),'consent_withdrawn_at'=>null,'consent_version'=>config('careers.talent_consent_version'),'consent_token_hash'=>hash('sha256',$token),'consent_token_encrypted'=>Crypt::encryptString($token),'status'=>'active','delete_after'=>now()->addDays(config('careers.profile_retention_days'))]);}
        else $profile=CareerTalentProfile::query()->create(['profile_uuid'=>(string)Str::uuid(),'reference'=>'EXT-'.Str::upper(Str::random(10)),'full_name_encrypted'=>Crypt::encryptString(trim(strip_tags($payload['full_name']))),'email_hash'=>$hash,'email_encrypted'=>Crypt::encryptString($email),'department_encrypted'=>isset($payload['department'])?Crypt::encryptString($payload['department']):null,'linkedin_encrypted'=>isset($payload['linkedin_url'])?Crypt::encryptString($payload['linkedin_url']):null,'portfolio_encrypted'=>isset($payload['portfolio_url'])?Crypt::encryptString($payload['portfolio_url']):null,'communication_consent'=>true,'consent_version'=>config('careers.talent_consent_version'),'consented_at'=>now(),'consent_token_hash'=>hash('sha256',$token),'consent_token_encrypted'=>Crypt::encryptString($token),'status'=>'active','delete_after'=>now()->addDays(config('careers.profile_retention_days'))]);
        if($request->hasFile('cv')){$document=$this->documents->store($request->file('cv'),['application_id'=>null,'talent_profile_id'=>$profile->id]);if(config('listing.malware_scanner_connected',false))ScanCareerDocument::dispatch($document->id)->afterCommit();}
        SendCareerTalentEmail::dispatch($profile->id,'talent-'.$profile->id.'-'.$profile->consented_at->timestamp)->afterCommit();
        return response()->json(['data'=>['reference'=>$profile->reference,'consent_withdrawal_token'=>$token]],202);
    }

    public function withdrawTalent(Request $request): JsonResponse
    {
        $payload=$request->validate(['token'=>['required','string','size:64']]);$profile=CareerTalentProfile::query()->where('consent_token_hash',hash('sha256',$payload['token']))->first();
        if(!$profile)return response()->json(['message'=>'The withdrawal link is invalid or expired.'],410);
        $profile->update(['communication_consent'=>false,'consent_withdrawn_at'=>now(),'consent_token_hash'=>hash('sha256',Str::random(64)),'consent_token_encrypted'=>null,'status'=>'withdrawn']);
        return response()->json(['message'=>'Your recruitment communication consent has been withdrawn. You can request deletion through ExaEarn Support.']);
    }

    public function withdrawApplication(Request $request): JsonResponse
    {
        $payload=$request->validate(['token'=>['required','string','size:64']]);$application=CareerApplication::query()->where('withdrawal_token_hash',hash('sha256',$payload['token']))->whereNull('deleted_at')->first();
        if(!$application)return response()->json(['message'=>'This application link is invalid or expired.'],410);
        if(!in_array($application->status,['withdrawn','archived'],true))$application->update(['status'=>'withdrawn','status_changed_at'=>now(),'withdrawn_at'=>now()]);
        return response()->json(['message'=>'Your application has been withdrawn. Contact ExaEarn Support if you want to request deletion of your personal data.']);
    }

    public function departments(): JsonResponse { return response()->json(['data'=>CareerDepartment::query()->orderBy('sort_order')->orderBy('name')->get()]); }

    public function saveDepartment(Request $request): JsonResponse { $data=$request->validate(['name'=>['required','string','max:100'],'description'=>['nullable','string','max:2000'],'sort_order'=>['nullable','integer','min:0','max:10000'],'is_active'=>['nullable','boolean']]);$department=CareerDepartment::query()->updateOrCreate(['slug'=>Str::slug($data['name'])],array_merge($data,['slug'=>Str::slug($data['name'])]));$this->audit->log($request->user(),'admin.careers.department.saved',['department_id'=>$department->id],$request);return response()->json(['data'=>$department]); }

    public function adminJobs(): JsonResponse { return response()->json(['data'=>CareerJob::query()->with('department')->withCount('applications')->latest()->paginate(30)]); }

    public function saveJob(Request $request, ?CareerJob $job = null): JsonResponse
    {
        $data=$request->validate(['department_id'=>['required','exists:career_departments,id'],'title'=>['required','string','max:180'],'slug'=>['nullable','string','max:160','regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',Rule::unique('career_jobs','slug')->ignore($job?->id)],'location'=>['required','string','max:160'],'work_type'=>['required','string','max:40'],'employment_type'=>['required',Rule::in(['FULL_TIME','PART_TIME','CONTRACTOR','TEMPORARY','INTERN','VOLUNTEER','PER_DIEM','OTHER'])],'summary'=>['required','string','max:1000'],'description'=>['required','string','max:30000'],'requirements'=>['nullable','array','max:40'],'requirements.*'=>['string','max:1000'],'screening_questions'=>['nullable','array','max:30'],'screening_questions.*.id'=>['required_with:screening_questions','string','max:64'],'screening_questions.*.label'=>['required_with:screening_questions','string','max:500'],'screening_questions.*.required'=>['nullable','boolean'],'status'=>['nullable',Rule::in(['draft','published','closed'])],'closes_at'=>['nullable','date','after:now']]);
        $data['slug']=$data['slug']??Str::slug($data['title']);$data['updated_by']=$request->user()->id;
        if($job){$job->update($data);}else{$data['job_uuid']=(string)Str::uuid();$data['created_by']=$request->user()->id;$job=CareerJob::query()->create($data);}
        if(($data['status']??null)==='published'&&!$job->published_at)$job->update(['published_at'=>now()]);
        $this->audit->log($request->user(),'admin.careers.job.saved',['job_id'=>$job->id,'status'=>$job->status],$request);
        return response()->json(['data'=>$job->load('department')],$job->wasRecentlyCreated?201:200);
    }

    public function adminCandidates(Request $request): JsonResponse
    {
        $request->validate(['status'=>['nullable',Rule::in(['submitted','review','shortlisted','interview','assessment','offer','hired','rejected','withdrawn','archived'])],'q'=>['nullable','string','max:100'],'page'=>['nullable','integer','min:1']]);
        $needle=trim((string)$request->query('q',''));
        $query=CareerApplication::query()->with(['job:id,title','documents'])->whereNull('deleted_at')->when($request->query('status'),fn($q,$status)=>$q->where('status',$status))->when($needle!=='' ,fn($q)=>$q->where(fn($inner)=>$inner->where('reference','ilike','%'.$needle.'%')->orWhere('email_hash',$this->blindIndex('email:'.mb_strtolower($needle)))->orWhere('name_hash',$this->blindIndex('name:'.mb_strtolower(trim(preg_replace('/\s+/u',' ',$needle)))))))->latest();
        return response()->json(['data'=>$query->paginate(30)->through(fn($item)=>$this->candidateView($item))]);
    }

    public function candidate(Request $request, CareerApplication $application): JsonResponse { $this->audit->log($request->user(),'admin.careers.candidate.viewed',['application_id'=>$application->id],$request);$item=$this->candidateView($application->load(['job','documents','interviews']));$item['screening_answers']=$application->screening_answers_encrypted?json_decode(Crypt::decryptString($application->screening_answers_encrypted),true):[];$item['notes']=$application->notes()->latest()->get()->map(fn($note)=>['id'=>$note->id,'body'=>Crypt::decryptString($note->body_encrypted),'created_at'=>$note->created_at]);$item['evaluations']=$application->evaluations()->latest()->get()->map(fn($evaluation)=>['id'=>$evaluation->id,'stage'=>$evaluation->stage,'rating'=>$evaluation->rating,'feedback'=>Crypt::decryptString($evaluation->feedback_encrypted),'created_at'=>$evaluation->created_at]);return response()->json(['data'=>$item]); }

    public function transition(Request $request, CareerApplication $application): JsonResponse
    {
        $data=$request->validate(['status'=>['required',Rule::in(['review','shortlisted','interview','assessment','offer','hired','rejected','archived'])],'reason'=>['nullable','string','max:1000']]);
        $allowed=['submitted'=>['review','rejected','archived'],'review'=>['shortlisted','rejected','archived'],'shortlisted'=>['interview','assessment','rejected','archived'],'interview'=>['assessment','offer','rejected','archived'],'assessment'=>['interview','offer','rejected','archived'],'offer'=>['hired','rejected','archived'],'hired'=>['archived'],'rejected'=>['archived'],'withdrawn'=>['archived'],'archived'=>[]];
        if(!in_array($data['status'],$allowed[$application->status]??[],true))return response()->json(['message'=>'That application status transition is not allowed.'],422);
        $old=$application->status;$application->update(['status'=>$data['status'],'status_changed_at'=>now()]);$this->audit->log($request->user(),'admin.careers.application.transitioned',['application_id'=>$application->id,'from'=>$old,'to'=>$application->status,'reason'=>$data['reason']??null],$request);
        SendCareerEmail::dispatch($application->id,$application->status,'application-'.$application->id.'-'.$application->status)->afterCommit();
        return response()->json(['data'=>['status'=>$application->status]]);
    }

    public function adminTalent(Request $request): JsonResponse
    {
        $rows=CareerTalentProfile::query()->with('documents')->where('status','active')->latest()->paginate(30)->through(function($profile)use($request){$this->audit->log($request->user(),'admin.careers.talent.viewed',['profile_id'=>$profile->id],$request);return ['id'=>$profile->id,'reference'=>$profile->reference,'full_name'=>Crypt::decryptString($profile->full_name_encrypted),'email'=>Crypt::decryptString($profile->email_encrypted),'department'=>$profile->department_encrypted?Crypt::decryptString($profile->department_encrypted):null,'linkedin_url'=>$profile->linkedin_encrypted?Crypt::decryptString($profile->linkedin_encrypted):null,'portfolio_url'=>$profile->portfolio_encrypted?Crypt::decryptString($profile->portfolio_encrypted):null,'consent'=>$profile->communication_consent,'documents'=>$profile->documents];});
        return response()->json(['data'=>$rows]);
    }

    public function deleteTalent(Request $request, CareerTalentProfile $profile): JsonResponse
    {
        foreach ($profile->documents as $document) $this->documents->delete($document);
        $profile->update(['full_name_encrypted'=>Crypt::encryptString('[deleted]'),'email_encrypted'=>Crypt::encryptString('[deleted]'),'email_hash'=>$this->blindIndex('deleted-talent:'.$profile->id.':'.Str::random(24)),'department_encrypted'=>null,'linkedin_encrypted'=>null,'portfolio_encrypted'=>null,'communication_consent'=>false,'consent_token_hash'=>hash('sha256',Str::random(64)),'consent_token_encrypted'=>null,'status'=>'expired','delete_after'=>null]);
        $this->audit->log($request->user(),'admin.careers.talent.deleted',['profile_id'=>$profile->id],$request);
        return response()->json(['message'=>'Talent profile personal data was deleted.']);
    }

    public function deleteCandidate(Request $request, CareerApplication $application): JsonResponse
    {
        $application->update(['full_name_encrypted'=>Crypt::encryptString('[deleted]'),'name_hash'=>$this->blindIndex('deleted-name:'.$application->id.':'.Str::random(24)),'email_encrypted'=>Crypt::encryptString('[deleted]'),'email_hash'=>$this->blindIndex('deleted-email:'.$application->id.':'.Str::random(24)),'withdrawal_token_encrypted'=>null,'phone_encrypted'=>null,'cover_letter_encrypted'=>null,'experience_encrypted'=>null,'linkedin_encrypted'=>null,'github_encrypted'=>null,'portfolio_encrypted'=>null,'screening_answers_encrypted'=>null,'deleted_at'=>now(),'status'=>'archived']);
        foreach($application->documents as $document)$this->documents->delete($document);
        $application->notes()->delete();$application->evaluations()->delete();$application->interviews()->delete();
        $this->audit->log($request->user(),'admin.careers.candidate.deleted',['application_id'=>$application->id],$request);
        return response()->json(['message'=>'Candidate personal data was deleted.']);
    }

    public function note(Request $request, CareerApplication $application): JsonResponse { $data=$request->validate(['body'=>['required','string','max:5000']]);$note=$application->notes()->create(['admin_id'=>$request->user()->id,'body_encrypted'=>Crypt::encryptString($data['body'])]);$this->audit->log($request->user(),'admin.careers.note.created',['application_id'=>$application->id,'note_id'=>$note->id],$request);return response()->json(['data'=>['id'=>$note->id,'body'=>$data['body']]],201); }

    public function interview(Request $request, CareerApplication $application): JsonResponse { if(!in_array($application->status,['shortlisted','interview','assessment'],true))return response()->json(['message'=>'Only shortlisted or active interview and assessment candidates can be scheduled.'],422);$data=$request->validate(['starts_at'=>['required','date','after:now'],'duration_minutes'=>['required','integer','min:15','max:240'],'format'=>['required','string','max:40'],'location'=>['nullable','string','max:1000'],'candidate_message'=>['required','string','max:3000']]);$interview=$application->interviews()->create(['starts_at'=>$data['starts_at'],'duration_minutes'=>$data['duration_minutes'],'format'=>$data['format'],'location_encrypted'=>isset($data['location'])?Crypt::encryptString($data['location']):null,'candidate_message_encrypted'=>Crypt::encryptString($data['candidate_message']),'created_by'=>$request->user()->id]);if($application->status==='shortlisted')$application->update(['status'=>'interview','status_changed_at'=>now()]);$this->audit->log($request->user(),'admin.careers.interview.scheduled',['application_id'=>$application->id,'interview_id'=>$interview->id],$request);SendCareerEmail::dispatch($application->id,'interview','interview-'.$interview->id,['{{interview_time}}'=>$interview->starts_at->timezone(config('app.timezone'))->format('F j, Y g:i A T'),'{{interview_duration}}'=>(string)$interview->duration_minutes,'{{interview_format}}'=>$interview->format])->afterCommit();return response()->json(['data'=>$interview],201); }

    public function evaluate(Request $request, CareerApplication $application): JsonResponse { $data=$request->validate(['stage'=>['required',Rule::in(['review','interview','assessment','offer'])],'rating'=>['nullable','integer','min:1','max:5'],'feedback'=>['required','string','max:5000']]);$evaluation=CareerEvaluation::query()->create(['application_id'=>$application->id,'admin_id'=>$request->user()->id,'stage'=>$data['stage'],'rating'=>$data['rating']??null,'feedback_encrypted'=>Crypt::encryptString($data['feedback'])]);$this->audit->log($request->user(),'admin.careers.evaluation.created',['application_id'=>$application->id,'evaluation_id'=>$evaluation->id],$request);return response()->json(['data'=>['id'=>$evaluation->id]],201); }

    public function download(Request $request, CareerDocument $document): StreamedResponse|JsonResponse
    {
        abort_unless($document->scan_status==='clean',423,'Document is quarantined until malware scanning is configured and passes.');
        abort_unless(!$document->delete_after || $document->delete_after->isFuture(),410,'Document access has expired under the recruitment retention policy.');
        abort_unless($request->user()->hasPermission('careers.documents.view'),403);
        $disk=Storage::disk($document->storage_disk);abort_unless($disk->exists($document->storage_path),404);
        $this->audit->log($request->user(),'admin.careers.document.downloaded',['document_id'=>$document->id],$request);
        return response()->streamDownload(fn()=>$disk->readStream($document->storage_path),$document->original_name,['Content-Type'=>$document->mime_type,'Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff']);
    }

    public function analytics(): JsonResponse { return response()->json(['data'=>['applications'=>CareerApplication::query()->selectRaw('status,count(*) as total')->groupBy('status')->pluck('total','status'),'open_jobs'=>CareerJob::query()->where('status','published')->count(),'talent_profiles'=>CareerTalentProfile::query()->where('status','active')->count(),'by_department'=>CareerApplication::query()->join('career_jobs','career_jobs.id','=','career_applications.job_id')->join('career_departments','career_departments.id','=','career_jobs.department_id')->selectRaw('career_departments.name,count(career_applications.id) as total')->groupBy('career_departments.name')->pluck('total','career_departments.name')]]); }

    public function templates(): JsonResponse { return response()->json(['data'=>CareerEmailTemplate::query()->orderBy('event_key')->get()]); }
    public function saveTemplate(Request $request): JsonResponse { $data=$request->validate(['event_key'=>['required',Rule::in(['application_confirmation','review','shortlisted','interview','assessment','offer','hired','rejected','withdrawn','talent_confirmation'])],'subject'=>['required','string','max:200'],'body'=>['required','string','max:10000'],'is_active'=>['required','boolean']]);$template=CareerEmailTemplate::query()->updateOrCreate(['event_key'=>$data['event_key']],array_merge($data,['updated_by'=>$request->user()->id]));$this->audit->log($request->user(),'admin.careers.email_template.saved',['event_key'=>$template->event_key],$request);return response()->json(['data'=>$template]); }

    private function candidateView(CareerApplication $item): array
    {
        return ['id'=>$item->id,'reference'=>$item->reference,'job'=>$item->job?->title,'full_name'=>Crypt::decryptString($item->full_name_encrypted),'email'=>Crypt::decryptString($item->email_encrypted),'phone'=>$item->phone_encrypted?Crypt::decryptString($item->phone_encrypted):null,'cover_letter'=>$item->cover_letter_encrypted?Crypt::decryptString($item->cover_letter_encrypted):null,'experience'=>$item->experience_encrypted?Crypt::decryptString($item->experience_encrypted):null,'linkedin_url'=>$item->linkedin_encrypted?Crypt::decryptString($item->linkedin_encrypted):null,'github_url'=>$item->github_encrypted?Crypt::decryptString($item->github_encrypted):null,'portfolio_url'=>$item->portfolio_encrypted?Crypt::decryptString($item->portfolio_encrypted):null,'status'=>$item->status,'created_at'=>$item->created_at,'documents'=>$item->documents->map(fn($doc)=>['id'=>$doc->id,'name'=>$doc->original_name,'scan_status'=>$doc->scan_status]),'interviews'=>$item->interviews??[]];
    }

    private function blindIndex(string $value): string
    {
        return hash_hmac('sha256', mb_strtolower(trim($value)), (string) config('app.key'));
    }
}
