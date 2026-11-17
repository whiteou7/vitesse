# VBT tracker board v2. Single source of truth: parts, nets, placement.
# Board coordinates in mm, origin at the top-left corner, Y down. The antenna end of the module is the top edge.
P='Package_TO_SOT_SMD:'
R0402='Resistor_SMD:R_0402_1005Metric'; C0402='Capacitor_SMD:C_0402_1005Metric'
C0805='Capacitor_SMD:C_0805_2012Metric'; LED0603='LED_SMD:LED_0603_1608Metric'
PH='Connector_JST:JST_PH_B{n}B-PH-K_1x0{n}_P2.00mm_Vertical'   # through-hole, hand-soldered
parts=[]
def part(ref,sym,fp,value,pins,pos,rot=0,lcsc='',mpn='',dnp=False,desc='',hand=False):
    parts.append(dict(ref=ref,sym=sym,fp=fp,value=value,pins=pins,pos=pos,rot=rot,lcsc=lcsc,mpn=mpn,dnp=dnp,desc=desc,hand=hand))
def ph(ref,n,value,pins,center,edge,desc):
    # through-hole JST-PH vertical header; footprint origin is pin 1. edge 'B' = bottom edge (pins run +x), 'R' = right edge (rot 90, pins run -y)
    cx,cy=center
    pos,rot=((cx-(n-1),H-3.8),0) if edge=='B' else ((W-3.8,cy+(n-1)),90)
    part(ref,f'Connector_Generic:Conn_01x0{n}',PH.format(n=n),value,pins,pos,rot,'',f'JST B{n}B-PH-K-S',desc=desc,hand=True)
def R(ref,val,a,b,pos,rot=0,lcsc=''): part(ref,'Device:R',R0402,val,{'1':a,'2':b},pos,rot,lcsc,f'0402 {val} 1%')
def C(ref,val,a,b,pos,rot=0,fp=C0402,lcsc='',mpn=''): part(ref,'Device:C',fp,val,{'1':a,'2':b},pos,rot,lcsc,mpn or f'{val} X5R/X7R')

W,H=52.0,50.0

# ---------------------------------------------------------------- MCU
esp={'1':'GND','2':'+3V3','3':'EN','27':'IO0','19':'ENC_A','20':'ENC_B','17':'SDA','18':'SCL','13':'USB_DN','14':'USB_DP',
     '39':'VBAT_ADC','38':'STDBY_N','34':'CHRG_N','40':'GND','41':'GND'}
part('U1','RF_Module:ESP32-S3-WROOM-1','vbt:ESP32-S3-WROOM-1_NoThermalVias','ESP32-S3-WROOM-1-N16R8',esp,(12.5,12.9),0,'C2913202','ESP32-S3-WROOM-1-N16R8',desc='MCU, WiFi + BLE, 16 MB flash, 8 MB PSRAM')
C('C5','100nF','+3V3','GND',(1.4,7.4),90,C0402,'C1525','100nF 0402')
R('R12','10k','EN','+3V3',(1.4,9.6),90,'C25744')
C('C8','1uF','EN','GND',(1.4,11.8),90,C0402,'C52923','1uF 0402')
C('C10','10uF','+3V3','GND',(1.4,14.0),90,C0402,'C15525','10uF 6.3V X5R 0402')
R('R13','10k','IO0','+3V3',(28.4,24.0),0,'C25744')

# ---------------------------------------------------------------- USB-C (off-board breakout on J1)
ph('J1',6,'USB-C',{'1':'USB_DN','2':'USB_DP','3':'CC1','4':'CC2','5':'VBUS','6':'GND'},(11.0,0),'B','To a USB-C breakout: D-, D+, CC1, CC2, VBUS, GND')
part('U6','Power_Protection:USBLC6-2SC6',P+'SOT-23-6','USBLC6-2SC6',{'1':'USB_DN','6':'USB_DN','3':'USB_DP','4':'USB_DP','2':'GND','5':'VBUS'},(9.0,31.4),0,'C7519','USBLC6-2SC6',desc='USB ESD protection')
R('R1','5.1k','CC1','GND',(12.4,33.0),90,'C25905'); R('R2','5.1k','CC2','GND',(13.6,33.0),90,'C25905')
C('C1','10uF','VBUS','GND',(15.9,33.0),90,C0402,'C15525','10uF 6.3V X5R 0402')

# ---------------------------------------------------------------- charger + power path
part('U2','vbt:TP4056','Package_SO:HSOP-8-1EP_3.9x4.9mm_P1.27mm_EP2.41x3.1mm','TP4056',
     {'1':'GND','2':'PROG','3':'GND','4':'VBUS','5':'VBAT','6':'STDBY_N','7':'CHRG_N','8':'VBUS','9':'GND'},(25.6,29.6),0,'C16581','TP4056 (ESOP-8)',desc='1-cell Li-ion charger, ~550 mA')
R('R4','2.2k','PROG','GND',(21.0,28.8),90,'C25879')
# charge status straight to the ESP32 (internal pull-ups): CHRG low = charging on IO41, STDBY low = full on IO2
# USB -> diode -> VSYS ; battery -> P-FET -> VSYS (FET off while USB is present)
part('D2','Device:D_Schottky','Diode_SMD:D_SOD-323','1N5819WS',{'1':'VSYS','2':'VBUS'},(31.4,27.0),0,'C191023','1N5819WS')
part('Q1','Transistor_FET:AO3401A',P+'SOT-23','AO3401A',{'1':'VBUS','2':'VSYS','3':'VBAT'},(35.6,30.4),0,'C15127','AO3401A')
R('R3','100k','VBUS','GND',(31.4,29.0),0,'C25741')
C('C2','10uF','VBAT','GND',(31.4,31.2),0,C0402,'C15525','10uF 6.3V X5R 0402')

# ---------------------------------------------------------------- battery (protected cell on J3; the cell's own protection board does over/under-voltage and short protection)
ph('J3',2,'BATTERY',{'1':'VBAT','2':'GND'},(25.0,0),'B','1-cell LiPo WITH its own protection board: 1 = +, 2 = -')
# battery reading: VBAT / 2 on IO1 (ADC1_CH0)
R('R16','100k','VBAT','VBAT_ADC',(24.4,8.6),0,'C25741'); R('R17','100k','VBAT_ADC','GND',(24.4,9.8),0,'C25741')
C('C12','100nF','VBAT_ADC','GND',(24.4,11.0),0,C0402,'C1525','100nF 0402')

# ---------------------------------------------------------------- power switch + config button (off-board, on J5 / J6)
ph('J5',2,'SWITCH',{'1':'VSYS','2':'VSYS_SW'},(36.0,0),'B','Power switch')
part('JP1','Jumper:SolderJumper_2_Open','Jumper:SolderJumper-2_P1.3mm_Open_RoundedPad1.0x1.5mm','BYPASS SW',{'1':'VSYS','2':'VSYS_SW'},(40.6,33.0),90,dnp=True,desc='Bridge to run without the power switch')
ph('J6',2,'BUTTON',{'1':'IO0','2':'GND'},(0,39.6),'R','Config button')

# ---------------------------------------------------------------- 3.3 V LDO
part('U3','Regulator_Linear:AP2112K-3.3',P+'SOT-23-5','AP2112K-3.3',{'1':'VSYS_SW','2':'GND','3':'VSYS_SW','5':'+3V3'},(28.2,19.6),0,'C51118','AP2112K-3.3TRG1',desc='600 mA LDO')
C('C3','10uF','VSYS_SW','GND',(25.0,19.0),90,C0402,'C15525','10uF 6.3V X5R 0402')
C('C4','10uF','+3V3','GND',(31.4,19.6),90,C0402,'C15525','10uF 6.3V X5R 0402')

# ---------------------------------------------------------------- 5 V boost for the encoder (E38S6G5 needs 5-24 V)
part('U4','Regulator_Switching:MT3608',P+'SOT-23-6','MT3608',{'1':'SW_BOOST','2':'GND','3':'FB_BOOST','4':'VSYS_SW','5':'VSYS_SW'},(30.0,11.0),0,'C84817','MT3608',desc='Boost to 5.6 V')
part('L1','Device:L','Inductor_SMD:L_Changjiang_FNR4018S','22uH',{'1':'VSYS_SW','2':'SW_BOOST'},(35.4,10.6),0,'C167810','FNR4018S220MT',desc='22 uH, 4x4x1.8 mm')
part('D1','Device:D_Schottky','Diode_SMD:D_SOD-123','B5819W',{'1':'+5V_ENC','2':'SW_BOOST'},(35.6,15.0),180,'C8598','B5819W')
R('R6','100k','+5V_ENC','FB_BOOST',(30.4,14.4),0,'C25741'); R('R7','12k','FB_BOOST','GND',(30.4,15.6),0,'C25752')
C('C6','10uF','VSYS_SW','GND',(30.0,8.2),0,C0402,'C15525','10uF 6.3V X5R 0402')
C('C7','22uF','+5V_ENC','GND',(38.4,18.0),90,C0805,'C45783','22uF 10V X5R 0805')

# ---------------------------------------------------------------- encoder + OLED
ph('J2',4,'ENCODER',{'1':'+5V_ENC','2':'GND','3':'ENC_A','4':'ENC_B'},(0,13.6),'R','Encoder: 5V, GND, A, B')
R('R8','4.7k','ENC_A','+3V3',(39.6,22.2),90,'C25900'); R('R9','4.7k','ENC_B','+3V3',(40.8,22.2),90,'C25900')
ph('J4',4,'OLED',{'1':'GND','2':'+3V3','3':'SDA','4':'SCL'},(0,27.6),'R','OLED: GND, 3V3, SDA, SCL')

# ---------------------------------------------------------------- mounting holes (M2)
for k,(x,y) in enumerate([(W-3.0,3.0),(3.0,32.0),(W-3.0,H-3.0)],1):
    part(f'H{k}','Mechanical:MountingHole','MountingHole:MountingHole_2.2mm_M2','M2',{},(x,y),0,dnp=True,desc='M2 mounting hole')

BOARD=dict(x0=0.0,x1=W,y0=0.0,y1=H)
ANT_Y=12.9-6.75          # no copper above this line (module antenna)
U1_BOX=(3.0,22.0,0.1,26.2)  # module body + pads, for the overlap check
HOLE_KEEPOUT=2.2          # copper-free radius around each mounting hole
power_nets=['GND','VBUS','VBAT','VSYS','VSYS_SW','+3V3','+5V_ENC','SW_BOOST']
