/* First-aid contents catalogue and per-bag records.
   Access protected by First-Aider Management session authorisation. */
(function () {
    const today = () => new Date().toISOString().slice(0, 10);
    const dateLabel = value => value ? new Date(value + "T00:00:00").toLocaleDateString("en-GB") : "—";
    const bagById = id => (firstAiderAdminData?.equipment_bags || []).find(b => Number(b.id) === Number(id));
    const catalogue = () => firstAiderAdminData?.master_contents || [];
    const contentsScreenStyles = `<style>
.fa-contents-screen{max-width:960px!important;margin:0 auto!important;padding:clamp(14px,3vw,26px)!important}
.fa-contents-screen .sp-form-panel{display:block!important;width:100%!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important}
.fa-contents-screen .fa-add-content-panel .um-create-field{margin:0 0 14px!important}
.fa-contents-screen .fa-add-content-panel .um-create-field-label{display:block!important;margin:0 0 7px!important;color:#555!important;font-size:12px!important;font-weight:750!important}
.fa-contents-screen .fa-add-content-panel .um-create-select{display:block!important;box-sizing:border-box!important;width:100%!important;min-height:44px!important;padding:10px 12px!important;border:1px solid #c9c9c9!important;border-radius:9px!important;background:#fff!important;color:#222!important;font:14px Arial,Helvetica,sans-serif!important}
.fa-contents-screen .fa-add-content-actions{display:flex!important;justify-content:flex-start!important;margin-top:4px!important}
.fa-contents-screen .fa-add-content-actions .primary-button{min-height:42px!important;padding:10px 16px!important;border-radius:9px!important;font-size:13px!important;font-weight:750!important}

.fa-contents-screen .fa-catalogue-list{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:9px!important;width:100%!important;max-width:none!important;margin:0!important;box-sizing:border-box!important}
.fa-contents-screen .fa-catalogue-row{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;align-items:center!important;justify-content:stretch!important;gap:12px!important;flex:1 1 100%!important;align-self:stretch!important;width:100%!important;max-width:none!important;min-width:0!important;min-height:0!important;box-sizing:border-box!important}
.fa-contents-screen .fa-catalogue-row{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;align-items:center!important;justify-content:stretch!important;gap:12px!important;flex:1 1 100%!important;align-self:stretch!important;width:100%!important;max-width:none!important;min-width:0!important;min-height:0!important;box-sizing:border-box!important;padding:11px 12px!important;border:1px solid #e5e5e5!important;border-radius:11px!important;background:#fff!important}
.fa-contents-screen .fa-catalogue-row>div:first-child{flex:1 1 auto!important;min-width:0!important}
.fa-contents-screen .fa-catalogue-copy{display:block!important;min-width:0!important}
.fa-contents-screen .fa-catalogue-copy strong{display:block!important;font-size:14px!important;line-height:1.35!important;font-weight:800!important;color:#222!important}
.fa-contents-screen .fa-catalogue-copy span{display:block!important;margin-top:5px!important;font-size:11px!important;line-height:1.3!important;color:#777!important}
.fa-contents-screen .fa-catalogue-actions{display:flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:flex-end!important;gap:6px!important;width:auto!important;flex-wrap:nowrap!important}
.fa-contents-screen .fa-catalogue-actions button{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;width:auto!important;min-width:0!important;max-width:none!important;min-height:34px!important;height:34px!important;padding:6px 9px!important;margin:0!important;font-size:11px!important;line-height:1!important;white-space:nowrap!important;border-radius:8px!important}





@media(max-width:480px){.fa-contents-screen{padding:12px!important}}
@media(max-width:520px){.fa-contents-screen .fa-catalogue-row{gap:9px!important;padding:11px!important}.fa-contents-screen .fa-catalogue-copy strong{font-size:14px!important}.fa-contents-screen .fa-catalogue-copy span{font-size:11px!important}.fa-contents-screen .fa-catalogue-actions{gap:5px!important}.fa-contents-screen .fa-catalogue-actions button{min-height:33px!important;height:33px!important;padding:6px 8px!important;font-size:10px!important}}
@media(max-width:360px){.fa-contents-screen .fa-catalogue-row{grid-template-columns:minmax(0,1fr)!important;align-items:stretch!important}.fa-contents-screen .fa-catalogue-actions{justify-content:flex-start!important;flex-wrap:wrap!important}}

/* Match the First-Aider dashboard section and heading treatment on the master catalogue screen. */
.fa-contents-screen .sp-editor-page-heading{display:flex!important;align-items:flex-end!important;justify-content:space-between!important;gap:12px!important;margin:4px 0 18px!important;padding:0!important;border:0!important;background:transparent!important}
.fa-contents-screen .sp-editor-page-heading h2{margin:5px 0 3px!important;color:#222!important;font-size:20px!important;font-weight:800!important;line-height:1.2!important}
.fa-contents-screen .sp-editor-page-heading p{margin:0!important;color:#777!important;font-size:11px!important;line-height:1.45!important}
.fa-contents-screen .sp-form-panel{margin:18px 0 0!important;padding:18px!important;border:1px solid #e1e1e1!important;border-radius:16px!important;background:#fff!important;box-shadow:0 3px 10px rgba(0,0,0,.035)!important}
.fa-contents-screen .sp-form-panel h3{margin:0 0 12px!important;color:#222!important;font-size:17px!important;font-weight:800!important}
.fa-contents-screen .form-group{margin:0 0 13px!important}
.fa-contents-screen .form-group label{display:block!important;margin:0 0 6px!important;color:#555!important;font-size:12px!important;font-weight:750!important}
.fa-contents-screen .form-group input,.fa-contents-screen .form-group select{box-sizing:border-box!important;width:100%!important;min-height:43px!important;padding:9px 11px!important;border:1px solid #c9c9c9!important;border-radius:9px!important;background:#fff!important;color:#222!important;font:14px Arial,Helvetica,sans-serif!important}
.fa-contents-screen .fa-expiry-setting{margin:12px 0!important}
.fa-contents-screen .fa-expiry-toggle{display:flex!important;align-items:flex-start!important;gap:10px!important;margin:0!important;padding:12px!important;border:1px solid #e4e4e4!important;border-radius:11px!important;background:#f7f7f7!important;color:#333!important}
.fa-contents-screen .fa-expiry-toggle strong,.fa-contents-screen .fa-expiry-toggle small{display:block!important}
.fa-contents-screen .fa-expiry-toggle strong{font-size:12px!important;font-weight:800!important}
.fa-contents-screen .fa-expiry-toggle small{margin-top:3px!important;color:#777!important;font-size:10px!important;line-height:1.4!important}
.fa-contents-screen .sp-editor-actions{display:flex!important;justify-content:flex-start!important;margin-top:12px!important}
.fa-contents-screen .fa-section{margin:18px 0 0!important;padding:18px!important;border:1px solid #e1e1e1!important;border-radius:16px!important;background:#fff!important;box-shadow:0 3px 10px rgba(0,0,0,.035)!important}
.fa-contents-screen .fa-section-heading{display:flex!important;align-items:flex-end!important;justify-content:space-between!important;gap:12px!important;margin:0 0 12px!important}
.fa-contents-screen .fa-section-heading h3{margin:5px 0 3px!important;color:#222!important;font-size:17px!important;font-weight:800!important}
.fa-contents-screen .fa-section-heading p{margin:0!important;color:#888!important;font-size:11px!important;line-height:1.45!important}
.fa-contents-screen .fa-section-heading .primary-button{flex:0 0 auto!important;width:auto!important;white-space:nowrap!important;padding:11px 14px!important;font-size:13px!important;border-radius:10px!important}
.fa-contents-screen .fa-equipment-list{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:12px!important;width:100%!important}
.fa-contents-screen .fa-equipment-card{box-sizing:border-box!important;width:100%!important;min-width:0!important;padding:13px!important;border:1px solid #e2e2e2!important;border-radius:13px!important;background:#fff!important}
.fa-contents-screen .fa-equipment-card-ready{border-left:4px solid #39845a!important}.fa-contents-screen .fa-equipment-card-unissued{border-left:4px solid #aaa!important}
.fa-contents-screen .fa-equipment-card-head{display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:12px!important}
.fa-contents-screen .fa-equipment-card-head>div{flex:1!important;min-width:0!important}
.fa-contents-screen .fa-equipment-card h4{margin:0!important;color:#222!important;font-size:14px!important;line-height:1.3!important}
.fa-contents-screen .fa-equipment-card p{margin:4px 0!important;color:#777!important;font-size:11px!important;line-height:1.4!important}
.fa-contents-screen .fa-equipment-pill{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;white-space:nowrap!important;min-height:27px!important;padding:6px 11px!important;border-radius:20px!important;font-size:10px!important;line-height:1!important;font-weight:850!important}
.fa-contents-screen .fa-equipment-issued{background:#e6f4eb!important;color:#176b37!important;border:1px solid #b7dfc5!important}.fa-contents-screen .fa-equipment-not-issued{background:#fff0d9!important;color:#8a4b08!important;border:1px solid #f0d19e!important}
.fa-contents-screen .fa-equipment-priority{display:inline-flex!important;margin-top:10px!important;padding:5px 9px!important;border-radius:6px!important;font-size:10px!important;font-weight:850!important}
.fa-contents-screen .fa-equipment-priority-ready{background:#e8f3eb!important;color:#176b37!important}.fa-contents-screen .fa-equipment-priority-unissued{background:#eee!important;color:#555!important}
.fa-contents-screen .fa-equipment-meta{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important;margin-top:14px!important}
.fa-contents-screen .fa-equipment-meta span{display:block!important;color:#888!important;font-size:9px!important;font-weight:800!important;text-transform:uppercase!important}
.fa-contents-screen .fa-equipment-meta strong{display:block!important;color:#333!important;font-size:11px!important}
.fa-contents-screen .fa-equipment-footer{display:flex!important;flex-wrap:wrap!important;justify-content:space-between!important;align-items:center!important;gap:8px!important;margin-top:13px!important;padding-top:10px!important;border-top:1px solid #eee!important}
.fa-contents-screen .fa-equipment-state{font-size:10px!important;font-weight:850!important}.fa-contents-screen .fa-equipment-ready{color:#176b37!important}.fa-contents-screen .fa-equipment-warning{color:#946200!important}
@media(max-width:480px){.fa-contents-screen .fa-section{padding:13px!important}.fa-contents-screen .fa-section-heading{align-items:flex-start!important}.fa-contents-screen .fa-section-heading .primary-button{padding:10px!important;font-size:12px!important}.fa-contents-screen .fa-equipment-card{padding:13px!important}.fa-contents-screen .fa-equipment-footer{justify-content:flex-start!important}.fa-contents-screen .fa-equipment-state{flex:1 0 100%!important}}
.fa-contents-screen .fa-master-expiry-copy{display:block!important;min-width:0!important}
.fa-contents-screen .fa-master-expiry-copy strong,.fa-contents-screen .fa-master-expiry-copy small{display:block!important;white-space:normal!important}
.fa-contents-screen .fa-master-expiry-copy small{margin-top:4px!important;line-height:1.4!important}
.fa-contents-screen .fa-master-edit-actions{padding-top:12px!important;border-top:1px solid #e5e5e5!important}
.fa-contents-screen .fa-master-edit-actions-row{display:flex!important;align-items:center!important;gap:8px!important;flex-wrap:wrap!important}
.fa-contents-screen .fa-master-edit-actions-row button{min-height:36px!important;padding:8px 12px!important;border-radius:8px!important;font-size:12px!important}
.fa-contents-screen .fa-empty{padding:20px!important;border:1px dashed #d8d8d8!important;border-radius:12px!important;background:#fafafa!important;color:#777!important;font-size:12px!important;text-align:center!important}
@media(max-width:480px){.fa-contents-screen .sp-form-panel{padding:13px!important}.fa-contents-screen .sp-editor-page-heading h2{font-size:19px!important}}

/* Master contents is rendered outside the First-Aider dashboard style block, so give the shared navigation the same complete styling here. */
.fa-contents-screen .fa-admin-nav{position:sticky;bottom:12px;z-index:30;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;width:100%;box-sizing:border-box;margin:20px 0 0;padding:9px 8px calc(9px + env(safe-area-inset-bottom,0px));border:1px solid #cbdbe7;border-radius:15px;background:rgba(247,251,254,.97);box-shadow:0 -6px 20px rgba(17,50,76,.12);backdrop-filter:blur(12px)}
.fa-contents-screen .fa-admin-nav button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-width:0;min-height:54px;width:100%;padding:7px 3px;border:1px solid transparent;border-radius:11px;background:transparent;color:#587184;font-size:10px;font-weight:750;line-height:1.15;white-space:normal}
.fa-contents-screen .fa-admin-nav button svg{width:19px;height:19px;flex:0 0 19px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.fa-contents-screen .fa-admin-nav button.is-active{border-color:#1d5275;background:linear-gradient(135deg,#143a58,#21658a);color:#fff;box-shadow:0 3px 9px rgba(20,58,88,.2)}
@media(max-width:560px){.fa-contents-screen .fa-admin-nav{gap:4px;margin:16px 0 0;padding:8px 5px calc(8px + env(safe-area-inset-bottom,0px))}.fa-contents-screen .fa-admin-nav button{min-height:51px;padding:6px 2px;font-size:9px}}

/* Individual bag contents screen styling is self-contained in this renderer. */
.fa-contents-screen .fa-bag-items{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:14px!important;width:100%!important}
.fa-contents-screen .fa-bag-item{padding:0!important;gap:0!important;overflow:hidden!important}
.fa-contents-screen .fa-bag-item-summary{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;min-height:58px!important;padding:13px 15px!important;cursor:pointer!important;list-style:none!important}
.fa-contents-screen .fa-bag-item-summary::-webkit-details-marker{display:none!important}
.fa-contents-screen .fa-bag-item-summary>strong{display:block!important;min-width:0!important;color:#222!important;font-size:15px!important;line-height:1.35!important;font-weight:800!important}
.fa-contents-screen .fa-bag-item-summary-meta{display:flex!important;align-items:center!important;justify-content:flex-end!important;gap:8px!important;flex:0 0 auto!important;max-width:60%!important}
.fa-contents-screen .fa-bag-item-summary-value{color:#555!important;font-size:12px!important;font-weight:750!important;white-space:nowrap!important}
.fa-contents-screen .fa-bag-item-summary .fa-item-alert,.fa-contents-screen .fa-bag-item-summary .fa-item-ok{display:inline-flex!important;align-items:center!important;justify-content:center!important;padding:5px 8px!important;border-radius:18px!important;font-size:10px!important;line-height:1.2!important;font-weight:800!important;white-space:nowrap!important;background:#fde8e8!important;color:#a61b1b!important}
.fa-contents-screen .fa-bag-item-summary .fa-item-ok{background:#e6f4eb!important;color:#176b37!important}
.fa-contents-screen .fa-bag-item-summary .fa-condition-serviceable{background:#e6f4eb!important;color:#176b37!important;border:1px solid #b7dfc5!important}
.fa-contents-screen .fa-bag-item-summary .fa-condition-damaged{background:#fff0d9!important;color:#8a4b08!important;border:1px solid #f0d19e!important}
.fa-contents-screen .fa-bag-item-summary .fa-condition-missing{background:#fde8e8!important;color:#a61b1b!important;border:1px solid #efb5b5!important}
.fa-contents-screen .fa-bag-item-chevron{width:8px!important;height:8px!important;border-right:2px solid #777!important;border-bottom:2px solid #777!important;transform:rotate(45deg)!important;transition:transform .15s ease!important;margin:0 3px 4px 5px!important}
.fa-contents-screen .fa-bag-item[open] .fa-bag-item-chevron{transform:rotate(225deg)!important;margin-bottom:0!important}
.fa-contents-screen .fa-bag-item-details{display:flex!important;flex-direction:column!important;gap:15px!important;padding:15px!important;border-top:1px solid #e7e7e7!important}
@media(max-width:480px){.fa-contents-screen .fa-bag-item-summary{gap:8px!important;padding:12px!important}.fa-contents-screen .fa-bag-item-summary>strong{font-size:13px!important}.fa-contents-screen .fa-bag-item-summary-meta{gap:5px!important;max-width:58%!important}.fa-contents-screen .fa-bag-item-summary-value{font-size:11px!important}.fa-contents-screen .fa-bag-item-summary .fa-item-alert,.fa-contents-screen .fa-bag-item-summary .fa-item-ok{font-size:9px!important;padding:4px 6px!important}}
.fa-contents-screen .fa-bag-item{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:15px!important;width:100%!important;min-width:0!important;padding:17px!important;border:1px solid #dedede!important;border-radius:13px!important;background:#fff!important;box-shadow:0 2px 7px rgba(0,0,0,.035)!important}
.fa-contents-screen .fa-bag-item-head{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;width:100%!important;padding:0 0 12px!important;border-bottom:1px solid #e7e7e7!important}
.fa-contents-screen .fa-bag-item-head strong{display:block!important;min-width:0!important;color:#222!important;font-size:16px!important;line-height:1.35!important;font-weight:800!important}
.fa-contents-screen .fa-bag-item-head .fa-item-alert,.fa-contents-screen .fa-bag-item-head .fa-item-ok{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;white-space:nowrap!important;padding:6px 10px!important;border-radius:20px!important;font-size:10px!important;line-height:1.2!important;font-weight:800!important;background:#fde8e8!important;color:#a61b1b!important}
.fa-contents-screen .fa-bag-item-head .fa-item-ok{background:#e6f4eb!important;color:#176b37!important}
.fa-contents-screen .fa-bag-item-fields{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important;width:100%!important;margin:0!important}
.fa-contents-screen .fa-bag-item-fields label{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:6px!important;min-width:0!important;width:100%!important;color:#555!important;font-size:12px!important;font-weight:750!important}
.fa-contents-screen .fa-bag-item-fields label b{color:#b42318!important}
.fa-contents-screen .fa-bag-item-fields input,.fa-contents-screen .fa-bag-item-fields select{display:block!important;width:100%!important;min-width:0!important;min-height:43px!important;margin:0!important;padding:9px 11px!important;border:1px solid #c9c9c9!important;border-radius:9px!important;background:#fff!important;color:#222!important;font:14px Arial,Helvetica,sans-serif!important}
.fa-contents-screen .fa-bag-item-foot{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;width:100%!important;padding-top:12px!important;border-top:1px solid #e7e7e7!important;color:#666!important;font-size:12px!important}
.fa-contents-screen .fa-bag-item-foot>span{display:block!important;min-width:0!important;line-height:1.4!important}
.fa-contents-screen .fa-bag-item-foot>div{display:flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:flex-end!important;gap:8px!important;flex-wrap:wrap!important;width:auto!important}
.fa-contents-screen .fa-checked-label{display:inline-flex!important;flex-direction:row!important;align-items:center!important;gap:7px!important;margin:0!important;color:#444!important;font-size:12px!important;font-weight:700!important;white-space:nowrap!important}
.fa-contents-screen .fa-checked-label input{width:17px!important;height:17px!important;margin:0!important;accent-color:#222!important}
.fa-contents-screen .fa-bag-item-foot button{display:inline-flex!important;align-items:center!important;justify-content:center!important;min-height:36px!important;padding:8px 13px!important;border-radius:8px!important;font-size:12px!important;font-weight:750!important;white-space:nowrap!important}
.fa-contents-screen .fa-bag-items .fa-empty{padding:18px!important;border:1px dashed #ccc!important;border-radius:11px!important;background:#fafafa!important;color:#777!important;text-align:center!important;font-size:13px!important}
@media(max-width:560px){.fa-contents-screen .fa-bag-item{padding:14px!important;gap:13px!important}.fa-contents-screen .fa-bag-item-head{align-items:flex-start!important;flex-direction:column!important;gap:8px!important}.fa-contents-screen .fa-bag-item-head strong{font-size:15px!important}.fa-contents-screen .fa-bag-item-fields{grid-template-columns:minmax(0,1fr)!important;gap:11px!important}.fa-contents-screen .fa-bag-item-foot{align-items:stretch!important;flex-direction:column!important;gap:11px!important}.fa-contents-screen .fa-bag-item-foot>div{justify-content:flex-start!important;width:100%!important}.fa-contents-screen .fa-bag-item-foot button{min-height:40px!important}}

/* Match the actual First-Aider dashboard hero and Equipment card components. */
.fa-contents-screen .fa-overview-hero{position:relative!important;overflow:hidden!important;border:0!important;border-radius:19px!important;background:linear-gradient(135deg,#171717 0%,#292929 100%)!important;box-shadow:none!important;padding:22px!important;margin:4px 0 18px!important;color:#fff!important}
.fa-contents-screen .fa-overview-hero:after{content:""!important;position:absolute!important;right:-48px!important;top:-88px!important;width:210px!important;height:210px!important;border:1px solid rgba(255,255,255,.16)!important;border-radius:50%!important;box-shadow:0 0 0 22px rgba(255,255,255,.045),0 0 0 48px rgba(255,255,255,.03)!important;pointer-events:none!important}
.fa-contents-screen .fa-overview-hero .system-admin-hero-copy{position:relative!important;z-index:1!important}
.fa-contents-screen .fa-overview-hero .system-admin-kicker{display:block!important;color:#bdbdbd!important;font-size:9px!important;font-weight:850!important;letter-spacing:1.35px!important;text-transform:uppercase!important}
.fa-contents-screen .fa-overview-hero h2{position:relative!important;z-index:1!important;margin:7px 0 5px!important;color:#fff!important;font-size:28px!important;line-height:1.05!important;font-weight:850!important;letter-spacing:-.6px!important}
.fa-contents-screen .fa-overview-hero p{position:relative!important;z-index:1!important;margin:0!important;color:#d0d0d0!important;font-size:12px!important;line-height:1.45!important}
.fa-contents-screen .fa-summary{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px!important;margin:0 0 18px!important}
.fa-contents-screen .fa-summary-card{display:block!important;position:relative!important;overflow:hidden!important;box-sizing:border-box!important;padding:14px 12px!important;border:1px solid #303030!important;border-radius:13px!important;background:#222!important;color:#fff!important;min-width:0!important;text-align:left!important}
.fa-contents-screen .fa-summary-card:after{content:""!important;position:absolute!important;right:-38px!important;top:-72px!important;width:170px!important;height:170px!important;border:1.5px solid rgba(255,255,255,.28)!important;border-radius:50%!important;box-shadow:0 0 0 18px rgba(255,255,255,.10),0 0 0 38px rgba(255,255,255,.075)!important;pointer-events:none!important}
.fa-contents-screen .fa-summary-card strong,.fa-contents-screen .fa-summary-card span{position:relative!important;z-index:1!important;display:block!important}
.fa-contents-screen .fa-summary-card strong{font-size:27px!important;line-height:1.05!important;font-weight:850!important;font-variant-numeric:tabular-nums!important}
.fa-contents-screen .fa-summary-card span{margin-top:6px!important;color:#c3c3c3!important;font-size:10px!important;font-weight:800!important;letter-spacing:.55px!important;text-transform:uppercase!important}
.fa-contents-screen .fa-equipment-list{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:12px!important;width:100%!important}
.fa-contents-screen .fa-equipment-card{box-sizing:border-box!important;width:100%!important;min-width:0!important;padding:13px!important;border:1px solid #e2e2e2!important;border-radius:13px!important;background:#fff!important;box-shadow:none!important}
.fa-contents-screen .fa-equipment-card-head{display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:12px!important}
.fa-contents-screen .fa-equipment-card-head>div{flex:1!important;min-width:0!important}
.fa-contents-screen .fa-equipment-card h4{margin:0!important;color:#222!important;font-size:14px!important;line-height:1.3!important;font-weight:800!important}
.fa-contents-screen .fa-equipment-card p{margin:4px 0!important;color:#777!important;font-size:11px!important;line-height:1.4!important}
.fa-contents-screen .fa-equipment-pill{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;white-space:nowrap!important;min-height:27px!important;padding:6px 11px!important;border-radius:20px!important;font-size:10px!important;line-height:1!important;font-weight:850!important}
.fa-contents-screen .fa-equipment-issued{background:#e6f4eb!important;color:#176b37!important;border:1px solid #b7dfc5!important}
.fa-contents-screen .fa-equipment-not-issued{background:#fff0d9!important;color:#8a4b08!important;border:1px solid #f0d19e!important}
.fa-contents-screen .fa-equipment-footer{display:flex!important;flex-wrap:wrap!important;justify-content:space-between!important;align-items:center!important;gap:8px!important;margin-top:13px!important;padding-top:10px!important;border-top:1px solid #eee!important}
.fa-contents-screen .fa-equipment-footer .secondary-button{min-height:34px!important;padding:7px 11px!important;border-radius:8px!important;font-size:11px!important}
@media(max-width:480px){.fa-contents-screen .fa-overview-hero{padding:18px!important}.fa-contents-screen .fa-summary{gap:7px!important}.fa-contents-screen .fa-summary-card{padding:12px 9px!important}.fa-contents-screen .fa-summary-card strong{font-size:23px!important}.fa-contents-screen .fa-summary-card span{font-size:8px!important}}
@media(max-width:380px){.fa-contents-screen .fa-equipment-card-head{align-items:flex-start!important;flex-direction:column!important;gap:8px!important}.fa-contents-screen .fa-equipment-footer{justify-content:flex-start!important}}

/* Final overrides for the collapsible bag-item summary/details layout. */
.fa-contents-screen details.fa-bag-item{display:block!important;padding:0!important;gap:0!important;overflow:hidden!important}
.fa-contents-screen details.fa-bag-item>.fa-bag-item-summary{border:0!important;border-bottom:0!important;padding:13px 15px!important}
.fa-contents-screen details.fa-bag-item[open]>.fa-bag-item-summary{border-bottom:1px solid #e7e7e7!important}
/* Keep the item editor genuinely collapsed until its details row is opened. */
.fa-contents-screen details.fa-bag-item:not([open])>.fa-bag-item-details{display:none!important}
.fa-contents-screen details.fa-bag-item[open]>.fa-bag-item-details{display:flex!important}
/* The badge uses inline-flex styling, so explicitly honour the HTML hidden state. */
.fa-contents-screen .fa-bag-item-summary .fa-item-alert[hidden]{display:none!important}
</style>`;;


    window.showFirstAidMasterContents = function () {
        if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;
        const items = catalogue();
        const activeItems = items.filter(item => item.active);
        const expiryItems = activeItems.filter(item => item.expiry_required);
        const archivedItems = items.filter(item => !item.active);
        const rows = items.map(item => `
            <article class="fa-equipment-card">
              <div class="fa-equipment-card-head">
                <div>
                  <h4>${firstAiderEscape(item.item_name)}</h4>
                  <p>${item.expiry_required ? "Expiry date required for each bag" : "No expiry tracking required"}</p>
                </div>
                <span class="fa-equipment-pill ${item.active ? "fa-equipment-issued" : "fa-equipment-not-issued"}">${item.active ? "Active" : "Archived"}</span>
              </div>
              <div class="fa-equipment-footer">
                <span class="fa-equipment-state">${item.active ? "Available to add to bags" : "Archived from new bag allocation"}</span>
                <button type="button" class="secondary-button" onclick="showFirstAidMasterContentForm(${Number(item.id)})">Edit</button>
              </div>
            </article>`).join("");
        renderShell(`
          <div class="card system-admin-home fa-admin fa-contents-screen">${contentsScreenStyles}
            ${(currentUserRoles.includes("coach") || currentUserRoles.includes("admin")) ? '<button type="button" class="back-button fa-return-link" onclick="returnToPrimaryRole()">' + firstAiderReturnLabel() + '</button>' : ""}
            <header class="system-admin-hero fa-overview-hero"><div class="system-admin-hero-copy"><span class="system-admin-kicker">CLUB OPERATIONS</span><h2>First-Aider Management</h2><p>Manage the shared first-aid catalogue and set expiry requirements for items held in each bag.</p></div></header>
            <section class="fa-summary" aria-label="Master contents summary">
              <div class="fa-summary-card"><strong>${items.length}</strong><span>Catalogue items</span></div>
              <div class="fa-summary-card"><strong>${activeItems.length}</strong><span>Active</span></div>
              <div class="fa-summary-card"><strong>${expiryItems.length}</strong><span>Expiry required</span></div>
              <div class="fa-summary-card"><strong>${archivedItems.length}</strong><span>Archived</span></div>
            </section>
            <section class="fa-section">
              <div class="fa-section-heading"><div><h3>Master contents</h3><p>Reusable items available to add to first-aid bags, with expiry requirements set here.</p></div><button class="primary-button" onclick="showFirstAidMasterContentForm()">＋ Add item</button></div>
              <div class="fa-equipment-list">${rows || '<div class="fa-empty">No master contents have been added yet. Add an item to start building the catalogue.</div>'}</div>
            </section>
            ${window.renderFirstAiderNavigation("master")}
          </div>`);
    };

    window.showFirstAidMasterContentForm = function (editId) {
        if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;
        const edit = editId == null ? null : catalogue().find(item => Number(item.id) === Number(editId));
        if (editId != null && !edit) return;
        openClubFormModal({
            id: "firstAidMasterContentModal",
            kicker: "FIRST-AIDER MANAGEMENT · MASTER CONTENTS",
            title: edit ? "Edit catalogue item" : "Add catalogue item",
            description: "Set the item name and whether an expiry date must be recorded for each bag.",
            body: `
                <div class="um-create-field">
                    <label class="um-create-field-label" for="fa-master-name">Item name</label>
                    <input class="um-create-input" id="fa-master-name" type="text" maxlength="100" autocomplete="off" value="${firstAiderEscape(edit?.item_name || "")}" placeholder="e.g. Sterile dressing">
                </div>
                <div class="um-create-field">
                    <label class="um-create-check-row" for="fa-master-expiry">
                        <input id="fa-master-expiry" type="checkbox" ${edit?.expiry_required ? "checked" : ""}>
                        <span class="fa-master-expiry-copy"><strong>Expiry date required</strong><small class="um-create-hint">Missing or expired dates flag affected bags for review.</small></span>
                    </label>
                </div>
                ${edit ? `
                <div class="um-create-field fa-master-edit-actions">
                    <div class="fa-master-edit-actions-row">
                        ${edit.active ? `<button type="button" class="secondary-button" onclick="archiveFirstAidMasterContent(${Number(edit.id)})">Archive item</button>` : ""}
                        <button type="button" class="red-button" onclick="deleteFirstAidMasterContent(${Number(edit.id)})">Delete item</button>
                    </div>
                    <p class="um-create-hint">Archive to retain existing bag records. Delete permanently only when the item is no longer recorded in any bag.</p>
                </div>` : ""}`,
            submitLabel: edit ? "Save changes" : "Add item",
            onSubmit: () => saveFirstAidMasterContent(edit ? Number(edit.id) : null),
            focusId: "fa-master-name",
            submitOnEnter: true,
            onEnter: () => saveFirstAidMasterContent(edit ? Number(edit.id) : null)
        });
    };

    window.saveFirstAidMasterContent = async function (id) {
        if (!requireFirstAiderManagementSession()) return;
        const name = document.getElementById("fa-master-name")?.value?.trim() || "";
        const expiry = document.getElementById("fa-master-expiry")?.checked === true;
        if (!name) { await appAlert("Enter an item name.", "Item name required", "warning"); return; }
        const { data, error } = await supabaseClient.rpc("save_first_aid_master_content", {
            system_admin_pin: getFirstAiderManagementCredential(), requested_id: id == null ? null : Number(id),
            requested_name: name, requested_expiry_required: expiry, requested_active: true
        });
        if (error || !data?.success) { await appAlert(data?.message || error?.message || "The item could not be saved.", "Save failed", "danger"); return; }
        closeClubFormModal("firstAidMasterContentModal");
        if (!await loadFirstAiderAdminData()) return;
        showFirstAidMasterContents();
    };

    window.archiveFirstAidMasterContent = async function (id) {
        if (!requireFirstAiderManagementSession()) return;
        const item = catalogue().find(i => Number(i.id) === Number(id));
        if (!item || !await appConfirm('Archive "' + item.item_name + '"? Existing bag records will be retained.', "Archive item", "Archive")) return;
        const { data, error } = await supabaseClient.rpc("save_first_aid_master_content", {
            system_admin_pin: getFirstAiderManagementCredential(), requested_id: Number(id),
            requested_name: item.item_name, requested_expiry_required: item.expiry_required, requested_active: false
        });
        if (error || !data?.success) { await appAlert(data?.message || error?.message || "The item could not be archived.", "Archive failed", "danger"); return; }
        if (!await loadFirstAiderAdminData()) return;
        showFirstAidMasterContents();
    };

    window.deleteFirstAidMasterContent = async function (id) {
        if (!requireFirstAiderManagementSession()) return;
        const item = catalogue().find(i => Number(i.id) === Number(id));
        if (!item) return;
        if (!await appConfirm(
            'Permanently delete "' + item.item_name + '" from the master catalogue? Items already recorded in bags must be removed first. Archive is safer if you may need the item again.',
            "Delete catalogue item",
            "Delete"
        )) return;
        const { data, error } = await supabaseClient.rpc("delete_first_aid_master_content", {
            system_admin_pin: getFirstAiderManagementCredential(), requested_id: Number(id)
        });
        if (error || !data?.success) {
            await appAlert(data?.message || error?.message || "The item could not be deleted.", "Delete failed", "danger");
            return;
        }
        if (!await loadFirstAiderAdminData()) return;
        showFirstAidMasterContents();
    };

    window.showFirstAidBagContents = function (bagId) {
        if (!requireFirstAiderManagementSession() || !firstAiderAdminData) return;
        const bag = bagById(bagId);
        if (!bag) return;
        const items = bag.contents || [];
        window.firstAidBagCheckBatchId = (window.crypto && typeof window.crypto.randomUUID === 'function') ? window.crypto.randomUUID() : 'fa-' + Date.now() + '-' + Math.random().toString(16).slice(2);
        const available = catalogue().filter(i => i.active && !items.some(b => Number(b.master_content_id) === Number(i.id)));
        const options = ['<option value="">Choose an item from master contents</option>'].concat(available.map(i =>
            '<option value="' + Number(i.id) + '">' + firstAiderEscape(i.item_name) + (i.expiry_required ? ' · Expiry required' : '') + '</option>')).join("");
        const rows = items.map(item => {
            const expired = item.expiry_date && item.expiry_date < today();
            const noExpiry = item.expiry_required && !item.expiry_date;
            const conditionLabel = item.condition_status === "missing" ? "Missing" : item.condition_status === "damaged" ? "Damaged" : "Serviceable";
            const issue = expired ? "Expired" : noExpiry ? "Expiry missing" : item.condition_status !== "serviceable" ? conditionLabel : (!item.checked_at) ? "Not checked" : "";
            const summaryLabel = item.expiry_date
                ? new Date(item.expiry_date + "T00:00:00").toLocaleDateString("en-GB")
                : conditionLabel;
            const expiryAlert = expired ? "Expired" : noExpiry ? "Expiry missing" : "";
            const conditionClass = item.condition_status === "missing" ? "fa-condition-missing" : item.condition_status === "damaged" ? "fa-condition-damaged" : "fa-condition-serviceable";
            return `
              <details class="fa-bag-item">
                <summary class="fa-bag-item-summary">
                  <strong>${firstAiderEscape(item.item_name)}</strong>
                  <span class="fa-bag-item-summary-meta">
                    <span id="fa-summary-alert-${Number(item.id)}" class="fa-item-alert" ${expiryAlert ? "" : "hidden"}>${firstAiderEscape(expiryAlert)}</span>
                    <span id="fa-summary-condition-${Number(item.id)}" class="fa-bag-item-summary-condition ${conditionClass}">${firstAiderEscape(conditionLabel)}</span>
                    <span id="fa-summary-value-${Number(item.id)}" class="fa-bag-item-summary-value">${item.expiry_date ? firstAiderEscape(summaryLabel) : ""}</span>
                    <span class="fa-bag-item-chevron" aria-hidden="true"></span>
                  </span>
                </summary>
                <div class="fa-bag-item-details">
                  <div class="fa-bag-item-fields">
                    <label>Expiry date ${item.expiry_required ? "<b>*</b>" : "· Optional"}<input type="date" id="fa-expiry-${Number(item.id)}" value="${firstAiderEscape(item.expiry_date || "")}"></label>
                    <label>Condition<select id="fa-condition-${Number(item.id)}">
                      <option value="serviceable" ${item.condition_status === "serviceable" ? "selected" : ""}>Serviceable</option>
                      <option value="damaged" ${item.condition_status === "damaged" ? "selected" : ""}>Damaged</option>
                      <option value="missing" ${item.condition_status === "missing" ? "selected" : ""}>Missing</option>
                    </select></label>
                  </div>
                  <div class="fa-bag-item-foot"><span id="fa-item-lastchecked-${Number(item.id)}">${item.checked_at ? "Last checked " + new Date(item.checked_at).toLocaleString("en-GB", {day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}) : "Not yet checked"}</span>
                    <div><label class="fa-checked-label"><input type="checkbox" id="fa-checked-${Number(item.id)}"> Checked now</label>
                      <button type="button" class="secondary-button small-button" onclick="saveFirstAidBagContent(${Number(item.id)},${Number(bag.id)})">Save</button>
                      <button type="button" class="secondary-button small-button" onclick="removeFirstAidBagContent(${Number(item.id)},${Number(bag.id)})">Remove</button>
                    </div>
                  </div>
                </div>
              </details>`;
        }).join("");

        openClubFormModal({
            id: "firstAidBagContentsModal",
            kicker: "FIRST-AIDER MANAGEMENT · EQUIPMENT",
            title: firstAiderEscape(bag.bag_name || "First Aid Bag"),
            description: "Manage the shared catalogue allocation, expiry dates, item condition and checks for this bag.",
            body: `
              <div class="fa-contents-screen fa-bag-contents-modal">
                ${contentsScreenStyles}
                <section class="fa-section fa-add-content-panel">
                  <div class="fa-section-heading"><div><h3>Add from master contents</h3><p>Select an item from the shared catalogue to add it to this bag.</p></div></div>
                  <div class="um-create-field">
                    <label class="um-create-field-label" for="fa-add-master-item">Select item</label>
                    <select id="fa-add-master-item" class="um-create-select">${options}</select>
                    ${catalogue().some(i => i.active) ? "" : '<p class="um-create-hint">Add items to the master contents list first.</p>'}
                  </div>
                  <div class="fa-add-content-actions"><button type="button" class="primary-button" onclick="addFirstAidBagContent(${Number(bag.id)})">Add to bag</button></div>
                </section>
                <section class="fa-section">
                  <div class="fa-section-heading"><div><h3>Bag contents</h3><p>Each item has its own expiry date, condition and check record.</p></div></div>
                  <div class="fa-bag-items">${rows || '<div class="fa-empty">No contents have been added to this bag.</div>'}</div>
                </section>
              </div>`
        });
    };

    window.addFirstAidBagContent = async function (bagId) {
        if (!requireFirstAiderManagementSession()) return;
        const itemId = Number(document.getElementById("fa-add-master-item")?.value || 0);
        if (!itemId) { await appAlert("Choose an item from the master contents list.", "Select an item", "warning"); return; }
        const { data, error } = await supabaseClient.rpc("add_first_aid_bag_content", {
            system_admin_pin: getFirstAiderManagementCredential(), requested_bag_id: Number(bagId), requested_master_content_id: itemId
        });
        if (error || !data?.success) { await appAlert(data?.message || error?.message || "The item could not be added.", "Add failed", "danger"); return; }
        if (!await loadFirstAiderAdminData()) return;
        showFirstAidBagContents(bagId);
    };

    window.saveFirstAidBagContent = async function (id, bagId) {
        if (!requireFirstAiderManagementSession()) return;
        const item = (bagById(bagId)?.contents || []).find(i => Number(i.id) === Number(id));
        if (!item) return;
        const expiry = document.getElementById("fa-expiry-" + id)?.value || null;
        const condition = document.getElementById("fa-condition-" + id)?.value || "serviceable";
        const checked = document.getElementById("fa-checked-" + id)?.checked === true;
        if (item.expiry_required && !expiry) { await appAlert("This item requires an expiry date.", "Expiry date required", "warning"); return; }
        const { data, error } = await supabaseClient.rpc("update_first_aid_bag_content", {
            system_admin_pin: getFirstAiderManagementCredential(), requested_id: Number(id),
            requested_expiry_date: expiry, requested_condition_status: condition, requested_checked: checked,
            requested_check_batch_id: window.firstAidBagCheckBatchId || null
        });
        if (error || !data?.success) { await appAlert(data?.message || error?.message || "The item could not be saved.", "Save failed", "danger"); return; }
        const savedItem = (bagById(bagId)?.contents || []).find(i => Number(i.id) === Number(id));
        if (savedItem) {
            savedItem.expiry_date = expiry;
            savedItem.condition_status = condition;
            if (checked) {
                savedItem.checked_at = new Date().toISOString();
                savedItem.check_batch_id = window.firstAidBagCheckBatchId;
            }
        }
        // Refresh the collapsed summary immediately after a successful save.
        const conditionLabel = condition === "missing" ? "Missing" : condition === "damaged" ? "Damaged" : "Serviceable";
        const conditionBadge = document.getElementById("fa-summary-condition-" + id);
        if (conditionBadge) {
            conditionBadge.textContent = conditionLabel;
            conditionBadge.className = "fa-bag-item-summary-condition " + (condition === "missing" ? "fa-condition-missing" : condition === "damaged" ? "fa-condition-damaged" : "fa-condition-serviceable");
        }
        const expiryAlert = document.getElementById("fa-summary-alert-" + id);
        const isExpired = !!expiry && expiry < today();
        const needsExpiry = !!item.expiry_required && !expiry;
        if (expiryAlert) {
            expiryAlert.textContent = isExpired ? "Expired" : needsExpiry ? "Expiry missing" : "";
            expiryAlert.hidden = !(isExpired || needsExpiry);
        }
        const expiryValue = document.getElementById("fa-summary-value-" + id);
        if (expiryValue) expiryValue.textContent = expiry ? dateLabel(expiry) : "";
        const timestamp = document.getElementById("fa-item-lastchecked-" + id);
        if (timestamp && checked) timestamp.textContent = "Last checked " + new Date().toLocaleString("en-GB", {day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
        const saveButton = document.querySelector('button[onclick="saveFirstAidBagContent(' + Number(id) + ',' + Number(bagId) + ')"]');
        if (saveButton) {
            const original = saveButton.textContent;
            saveButton.textContent = "Saved";
            saveButton.disabled = true;
            setTimeout(() => { if (saveButton.isConnected) { saveButton.textContent = original; saveButton.disabled = false; } }, 1200);
        }
        if (data.inspection_complete) { if (!await loadFirstAiderAdminData()) return; showFirstAidBagContents(bagId); }
    };

    window.removeFirstAidBagContent = async function (id, bagId) {
        if (!requireFirstAiderManagementSession()) return;
        if (!await appConfirm("Remove this item from the bag? The record will be retained.", "Remove bag item", "Remove")) return;
        const { data, error } = await supabaseClient.rpc("remove_first_aid_bag_content", {
            system_admin_pin: getFirstAiderManagementCredential(), requested_id: Number(id)
        });
        if (error || !data?.success) { await appAlert(data?.message || error?.message || "The item could not be removed.", "Remove failed", "danger"); return; }
        if (!await loadFirstAiderAdminData()) return;
        showFirstAidBagContents(bagId);
    };
})();