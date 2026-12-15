use solana_program::{program_error::ProgramError, pubkey::Pubkey};

pub const DESK_LEN: usize = 152;
pub const ASSET_LEN: usize = 88;
pub const LOAN_LEN: usize = 308;
pub const OFFERED: u8 = 1;
pub const ACTIVE: u8 = 2;
pub const RETURNED: u8 = 3;

#[derive(Clone, Copy)]
pub enum Error {
    Unauthorized = 6000,
    InvalidConfig,
    InvalidAccount,
    InvalidState,
    OfferExpired,
    InvalidTerms,
    AssetBusy,
    WrongMint,
    WrongBorrower,
    InvalidToken,
}
impl From<Error> for ProgramError {
    fn from(value: Error) -> Self { Self::Custom(value as u32) }
}
pub type Result<T> = std::result::Result<T, ProgramError>;

pub struct Reader<'a> { bytes: &'a [u8], offset: usize }
impl<'a> Reader<'a> {
    pub fn new(bytes: &'a [u8]) -> Self { Self { bytes, offset: 0 } }
    pub fn array<const N: usize>(&mut self) -> Result<[u8; N]> {
        let end = self.offset.checked_add(N).ok_or(ProgramError::InvalidInstructionData)?;
        let part = self.bytes.get(self.offset..end).ok_or(ProgramError::InvalidInstructionData)?;
        self.offset = end;
        Ok(part.try_into().map_err(|_| ProgramError::InvalidInstructionData)?)
    }
    pub fn key(&mut self) -> Result<Pubkey> { Ok(Pubkey::new_from_array(self.array()?)) }
    pub fn u64(&mut self) -> Result<u64> { Ok(u64::from_le_bytes(self.array()?)) }
    pub fn i64(&mut self) -> Result<i64> { Ok(i64::from_le_bytes(self.array()?)) }
    pub fn u16(&mut self) -> Result<u16> { Ok(u16::from_le_bytes(self.array()?)) }
    pub fn end(&self) -> Result<()> {
        if self.offset == self.bytes.len() { Ok(()) } else { Err(ProgramError::InvalidInstructionData) }
    }
}

pub fn valid_text<const N: usize>(text: &[u8; N]) -> bool {
    let len = text.iter().position(|v| *v == 0).unwrap_or(N);
    len > 0 && text[..len].iter().all(|v| v.is_ascii_alphanumeric() || b"-_.".contains(v))
        && text[len..].iter().all(|v| *v == 0)
}
fn key(out: &mut Vec<u8>, value: &Pubkey) { out.extend_from_slice(value.as_ref()); }
fn header<'a>(data: &'a [u8], magic: &[u8; 8], len: usize) -> Result<Reader<'a>> {
    if data.len() != len || data.get(..8) != Some(magic) { return Err(Error::InvalidAccount.into()); }
    Ok(Reader::new(&data[8..]))
}

pub struct Desk {
    pub admin: Pubkey, pub worker: Pubkey, pub id: [u8; 16], pub mints: [Pubkey; 2],
}
impl Desk {
    pub fn decode(data: &[u8]) -> Result<Self> {
        let mut r = header(data, b"RDDESK01", DESK_LEN)?;
        Ok(Self { admin: r.key()?, worker: r.key()?, id: r.array()?, mints: [r.key()?, r.key()?] })
    }
    pub fn encode(&self) -> Vec<u8> {
        let mut v = b"RDDESK01".to_vec(); key(&mut v, &self.admin); key(&mut v, &self.worker);
        v.extend_from_slice(&self.id); for mint in &self.mints { key(&mut v, mint); } v
    }
}
pub struct Asset { pub desk: Pubkey, pub id: [u8; 16], pub current: Pubkey }
impl Asset {
    pub fn decode(data: &[u8]) -> Result<Self> {
        let mut r = header(data, b"RDASST01", ASSET_LEN)?;
        Ok(Self { desk: r.key()?, id: r.array()?, current: r.key()? })
    }
    pub fn encode(&self) -> Vec<u8> {
        let mut v = b"RDASST01".to_vec(); key(&mut v, &self.desk);
        v.extend_from_slice(&self.id); key(&mut v, &self.current); v
    }
}
pub struct Loan {
    pub status: u8, pub bump: u8, pub desk: Pubkey, pub asset: Pubkey, pub id: [u8; 32],
    pub worker: Pubkey, pub borrower: Pubkey, pub mint: Pubkey, pub principal: u64,
    pub term_hours: u16, pub expires: i64, pub funded: i64, pub due: i64, pub returned: i64,
    pub policy: [u8; 32], pub digest: [u8; 32],
}
impl Loan {
    pub fn decode(data: &[u8]) -> Result<Self> {
        let mut r = header(data, b"RDLOAN01", LOAN_LEN)?;
        let status = r.array::<1>()?[0];
        if ![OFFERED, ACTIVE, RETURNED].contains(&status) { return Err(Error::InvalidState.into()); }
        Ok(Self { status, bump: r.array::<1>()?[0], desk: r.key()?, asset: r.key()?, id: r.array()?,
            worker: r.key()?, borrower: r.key()?, mint: r.key()?, principal: r.u64()?,
            term_hours: r.u16()?, expires: r.i64()?, funded: r.i64()?, due: r.i64()?,
            returned: r.i64()?, policy: r.array()?, digest: r.array()? })
    }
    pub fn encode(&self) -> Vec<u8> {
        let mut v = b"RDLOAN01".to_vec(); v.extend_from_slice(&[self.status, self.bump]);
        key(&mut v, &self.desk); key(&mut v, &self.asset); v.extend_from_slice(&self.id);
        key(&mut v, &self.worker); key(&mut v, &self.borrower); key(&mut v, &self.mint);
        v.extend_from_slice(&self.principal.to_le_bytes()); v.extend_from_slice(&self.term_hours.to_le_bytes());
        for time in [self.expires, self.funded, self.due, self.returned] { v.extend_from_slice(&time.to_le_bytes()); }
        v.extend_from_slice(&self.policy); v.extend_from_slice(&self.digest); v
    }
}
