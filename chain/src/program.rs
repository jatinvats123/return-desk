use solana_program::{
    account_info::AccountInfo, clock::Clock, hash::hashv, instruction::{AccountMeta, Instruction},
    program::{invoke, invoke_signed}, program_error::ProgramError, pubkey, pubkey::Pubkey,
    rent::Rent, system_instruction, system_program, sysvar::Sysvar,
};
use crate::state::*;

pub const TOKEN: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const ATA: Pubkey = pubkey!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

fn require(ok: bool, error: Error) -> Result<()> { if ok { Ok(()) } else { Err(error.into()) } }
fn signer(a: &AccountInfo) -> Result<()> {
    if !a.is_signer { return Err(ProgramError::MissingRequiredSignature); } Ok(())
}
fn writable(a: &AccountInfo) -> Result<()> {
    require(a.is_writable, Error::InvalidAccount)
}
fn owned(a: &AccountInfo, program: &Pubkey) -> Result<()> { require(a.owner == program, Error::InvalidAccount) }
fn write(a: &AccountInfo, data: Vec<u8>) -> Result<()> {
    writable(a)?;
    let mut dest = a.try_borrow_mut_data()?;
    require(dest.len() == data.len(), Error::InvalidAccount)?;
    dest.copy_from_slice(&data); Ok(())
}
fn desk(program: &Pubkey, a: &AccountInfo) -> Result<Desk> {
    owned(a, program)?; let d = Desk::decode(&a.try_borrow_data()?)?;
    let expected = Pubkey::find_program_address(&[b"desk", d.admin.as_ref(), &d.id], program).0;
    require(*a.key == expected, Error::InvalidAccount)?; Ok(d)
}
fn asset(program: &Pubkey, a: &AccountInfo, desk_key: &Pubkey) -> Result<Asset> {
    owned(a, program)?; let v = Asset::decode(&a.try_borrow_data()?)?;
    let expected = Pubkey::find_program_address(&[b"asset", desk_key.as_ref(), &v.id], program).0;
    require(v.desk == *desk_key && *a.key == expected, Error::InvalidAccount)?; Ok(v)
}
fn loan(program: &Pubkey, a: &AccountInfo, desk_key: &Pubkey, asset_key: &Pubkey) -> Result<Loan> {
    owned(a, program)?; let v = Loan::decode(&a.try_borrow_data()?)?;
    let (expected, bump) = Pubkey::find_program_address(&[b"loan", asset_key.as_ref(), &v.id], program);
    require(v.desk == *desk_key && v.asset == *asset_key && *a.key == expected && v.bump == bump, Error::InvalidAccount)?;
    Ok(v)
}
fn mint(a: &AccountInfo) -> Result<()> {
    owned(a, &TOKEN)?; let data = a.try_borrow_data()?;
    require(data.len() == 82 && data[44] == 6 && data[45] == 1, Error::WrongMint)
}
pub fn canonical_token(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[owner.as_ref(), TOKEN.as_ref(), mint.as_ref()], &ATA).0
}
fn token(a: &AccountInfo, mint_key: &Pubkey, authority: &Pubkey) -> Result<u64> {
    owned(a, &TOKEN)?; let data = a.try_borrow_data()?;
    require(data.len() == 165, Error::InvalidToken)?;
    require(&data[..32] == mint_key.as_ref() && &data[32..64] == authority.as_ref()
        && data[108] == 1, Error::InvalidToken)?;
    Ok(u64::from_le_bytes(data[64..72].try_into().map_err(|_| Error::InvalidToken)?))
}
fn create_pda<'a>(payer: &AccountInfo<'a>, target: &AccountInfo<'a>, system: &AccountInfo<'a>,
    owner: &Pubkey, len: usize, seeds: &[&[u8]]) -> Result<()> {
    signer(payer)?; writable(payer)?; writable(target)?;
    require(*system.key == system_program::id(), Error::InvalidAccount)?;
    require(*target.owner == system_program::id() && target.data_is_empty(), Error::InvalidState)?;
    let minimum = Rent::get()?.minimum_balance(len);
    let needed = minimum.saturating_sub(target.lamports());
    if needed > 0 {
        invoke(&system_instruction::transfer(payer.key, target.key, needed), &[payer.clone(), target.clone(), system.clone()])?;
    }
    invoke_signed(&system_instruction::allocate(target.key, len as u64), &[target.clone(), system.clone()], &[seeds])?;
    invoke_signed(&system_instruction::assign(target.key, owner), &[target.clone(), system.clone()], &[seeds])?;
    Ok(())
}

pub fn initialize(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> Result<()> {
    let [admin, config, mint_a, mint_b, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys); };
    signer(admin)?;
    let mut r = Reader::new(data); let worker = r.key()?; let id = r.array::<16>()?;
    let mints = [r.key()?, r.key()?]; r.end()?;
    require(valid_text(&id) && worker != Pubkey::default() && mints[0] != mints[1], Error::InvalidConfig)?;
    require(*mint_a.key == mints[0] && *mint_b.key == mints[1], Error::WrongMint)?;
    mint(mint_a)?; mint(mint_b)?;
    let (expected, bump) = Pubkey::find_program_address(&[b"desk", admin.key.as_ref(), &id], program);
    require(*config.key == expected, Error::InvalidAccount)?;
    create_pda(admin, config, system, program, DESK_LEN, &[b"desk", admin.key.as_ref(), &id, &[bump]])?;
    write(config, Desk { admin: *admin.key, worker, id, mints }.encode())
}

pub fn register(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> Result<()> {
    let [admin, config, unit, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys); };
    signer(admin)?; let d = desk(program, config)?;
    require(d.admin == *admin.key, Error::Unauthorized)?;
    let mut r = Reader::new(data); let id = r.array::<16>()?; r.end()?;
    require(valid_text(&id), Error::InvalidConfig)?;
    let (expected, bump) = Pubkey::find_program_address(&[b"asset", config.key.as_ref(), &id], program);
    require(*unit.key == expected, Error::InvalidAccount)?;
    create_pda(admin, unit, system, program, ASSET_LEN, &[b"asset", config.key.as_ref(), &id, &[bump]])?;
    write(unit, Asset { desk: *config.key, id, current: Pubkey::default() }.encode())
}

pub fn offer(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> Result<()> {
    let [worker, config, unit, receipt, mint_account, previous, system] = accounts else { return Err(ProgramError::NotEnoughAccountKeys); };
    signer(worker)?; let d = desk(program, config)?; let mut a = asset(program, unit, config.key)?;
    require(*worker.key == d.worker, Error::Unauthorized)?;
    require(d.mints.contains(mint_account.key), Error::WrongMint)?; mint(mint_account)?;
    let mut r = Reader::new(data); let id = r.array::<32>()?; let borrower = r.key()?;
    let principal = r.u64()?; let term_hours = r.u16()?; let expires = r.i64()?;
    let policy = r.array::<32>()?; r.end()?;
    require(id != [0; 32] && borrower != Pubkey::default() && principal > 0
        && [4, 24].contains(&term_hours) && valid_text(&policy), Error::InvalidTerms)?;
    let now = Clock::get()?.unix_timestamp;
    require(expires > now, Error::OfferExpired)?;
    if a.current != Pubkey::default() {
        require(*previous.key == a.current, Error::AssetBusy)?;
        let prior = loan(program, previous, config.key, unit.key)?;
        require(prior.status == RETURNED || (prior.status == OFFERED && now >= prior.expires), Error::AssetBusy)?;
    } else { require(*previous.key == system_program::id(), Error::InvalidAccount)?; }
    let (expected, bump) = Pubkey::find_program_address(&[b"loan", unit.key.as_ref(), &id], program);
    require(*receipt.key == expected, Error::InvalidAccount)?;
    create_pda(worker, receipt, system, program, LOAN_LEN, &[b"loan", unit.key.as_ref(), &id, &[bump]])?;
    let digest = hashv(&[b"rd:terms:v1", config.key.as_ref(), unit.key.as_ref(), &id, worker.key.as_ref(),
        borrower.as_ref(), mint_account.key.as_ref(), &principal.to_le_bytes(), &term_hours.to_le_bytes(),
        &expires.to_le_bytes(), &policy]).to_bytes();
    let v = Loan { status: OFFERED, bump, desk: *config.key, asset: *unit.key, id,
        worker: *worker.key, borrower, mint: *mint_account.key, principal, term_hours, expires,
        funded: 0, due: 0, returned: 0, policy, digest };
    write(receipt, v.encode())?; a.current = *receipt.key; write(unit, a.encode())
}

pub fn fund(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> Result<()> {
    require(data.is_empty(), Error::InvalidTerms)?;
    let [borrower, config, unit, receipt, mint_account, source, vault, token_program, system] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    signer(borrower)?; let d = desk(program, config)?; let a = asset(program, unit, config.key)?;
    let mut v = loan(program, receipt, config.key, unit.key)?;
    require(v.status == OFFERED, Error::InvalidState)?;
    require(v.borrower == *borrower.key, Error::WrongBorrower)?;
    require(v.worker == d.worker && a.current == *receipt.key, Error::InvalidState)?;
    require(v.mint == *mint_account.key && d.mints.contains(mint_account.key), Error::WrongMint)?;
    mint(mint_account)?;
    let now = Clock::get()?.unix_timestamp; require(now < v.expires, Error::OfferExpired)?;
    require(*token_program.key == TOKEN, Error::InvalidToken)?;
    require(*source.key == canonical_token(borrower.key, mint_account.key), Error::InvalidToken)?;
    token(source, mint_account.key, borrower.key)?; writable(source)?;
    let (expected, bump) = Pubkey::find_program_address(&[b"vault", receipt.key.as_ref()], program);
    require(*vault.key == expected, Error::InvalidAccount)?;
    let due = now.checked_add(i64::from(v.term_hours) * 3600).ok_or(Error::InvalidTerms)?;
    create_pda(borrower, vault, system, &TOKEN, 165, &[b"vault", receipt.key.as_ref(), &[bump]])?;
    let mut init_data = vec![18]; init_data.extend_from_slice(receipt.key.as_ref());
    invoke(&Instruction { program_id: TOKEN, accounts: vec![AccountMeta::new(*vault.key, false),
        AccountMeta::new_readonly(*mint_account.key, false)], data: init_data },
        &[vault.clone(), mint_account.clone(), token_program.clone()])?;
    let before_source = token(source, mint_account.key, borrower.key)?;
    let before_vault = token(vault, mint_account.key, receipt.key)?;
    let mut transfer = vec![12]; transfer.extend_from_slice(&v.principal.to_le_bytes()); transfer.push(6);
    invoke(&Instruction { program_id: TOKEN, accounts: vec![AccountMeta::new(*source.key, false),
        AccountMeta::new_readonly(*mint_account.key, false), AccountMeta::new(*vault.key, false),
        AccountMeta::new_readonly(*borrower.key, true)], data: transfer },
        &[source.clone(), mint_account.clone(), vault.clone(), borrower.clone(), token_program.clone()])?;
    require(before_source.checked_sub(v.principal) == Some(token(source, mint_account.key, borrower.key)?)
        && before_vault.checked_add(v.principal) == Some(token(vault, mint_account.key, receipt.key)?), Error::InvalidToken)?;
    v.status = ACTIVE; v.funded = now; v.due = due; write(receipt, v.encode())
}

pub fn settle(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> Result<()> {
    require(data.is_empty(), Error::InvalidTerms)?;
    let [worker, config, unit, receipt, mint_account, destination, vault, token_program] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    signer(worker)?; let d = desk(program, config)?; let mut a = asset(program, unit, config.key)?;
    let mut v = loan(program, receipt, config.key, unit.key)?;
    require(*worker.key == d.worker && v.worker == *worker.key, Error::Unauthorized)?;
    require(v.status == ACTIVE && a.current == *receipt.key, Error::InvalidState)?;
    require(*mint_account.key == v.mint && d.mints.contains(mint_account.key), Error::WrongMint)?;
    mint(mint_account)?;
    require(*token_program.key == TOKEN, Error::InvalidToken)?;
    require(*destination.key == canonical_token(&v.borrower, mint_account.key), Error::InvalidToken)?;
    let expected_vault = Pubkey::find_program_address(&[b"vault", receipt.key.as_ref()], program).0;
    require(*vault.key == expected_vault, Error::InvalidAccount)?;
    writable(vault)?; writable(destination)?;
    let before_vault = token(vault, mint_account.key, receipt.key)?;
    // A missing original ATA must remain outstanding until it is recreated for
    // this same borrower. The worker cannot select a substitute recipient.
    let before_destination = token(destination, mint_account.key, &v.borrower)?;
    let mut transfer = vec![12]; transfer.extend_from_slice(&v.principal.to_le_bytes()); transfer.push(6);
    invoke_signed(&Instruction { program_id: TOKEN, accounts: vec![AccountMeta::new(*vault.key, false),
        AccountMeta::new_readonly(*mint_account.key, false), AccountMeta::new(*destination.key, false),
        AccountMeta::new_readonly(*receipt.key, true)], data: transfer },
        &[vault.clone(), mint_account.clone(), destination.clone(), receipt.clone(), token_program.clone()],
        &[&[b"loan", unit.key.as_ref(), &v.id, &[v.bump]]])?;
    require(before_vault.checked_sub(v.principal) == Some(token(vault, mint_account.key, receipt.key)?)
        && before_destination.checked_add(v.principal) == Some(token(destination, mint_account.key, &v.borrower)?), Error::InvalidToken)?;
    v.status = RETURNED; v.returned = Clock::get()?.unix_timestamp;
    write(receipt, v.encode())?;
    a.current = Pubkey::default(); write(unit, a.encode())
}
