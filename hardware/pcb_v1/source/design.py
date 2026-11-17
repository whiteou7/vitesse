# Single source of truth: parts, nets, placement (board coords: X = case x, Y = -case y, mm)
P='Package_TO_SOT_SMD:'
R0402='Resistor_SMD:R_0402_1005Metric'; C0402='Capacitor_SMD:C_0402_1005Metric'
C0603='Capacitor_SMD:C_0603_1608Metric'; C0805='Capacitor_SMD:C_0805_2012Metric'
parts=[]
def part(ref,sym,fp,value,pins,pos,rot=0,lcsc='',mpn='',dnp=False,desc=''):
    parts.append(dict(ref=ref,sym=sym,fp=fp,value=value,pins=pins,pos=pos,rot=rot,lcsc=lcsc,mpn=mpn,dnp=dnp,desc=desc))
def R(ref,val,a,b,pos,rot=0,lcsc=''): part(ref,'Device:R',R0402,val,{'1':a,'2':b},pos,rot,lcsc,f'0402 {val} 1%')
def C(ref,val,a,b,pos,rot=0,fp=C0402,lcsc='',mpn=''): part(ref,'Device:C',fp,val,{'1':a,'2':b},pos,rot,lcsc,mpn or f'{val} X5R/X7R')

esp={'1':'GND','2':'+3V3','3':'EN','27':'IO0','19':'ENC_A','20':'ENC_B','17':'SDA','18':'SCL','13':'USB_DN','14':'USB_DP','40':'GND','41':'GND'}
part('U1','RF_Module:ESP32-S3-WROOM-1','vbt:ESP32-S3-WROOM-1_NoThermalVias','ESP32-S3-WROOM-1-N8',esp,(57.0,-7.8),0,'C2913202','ESP32-S3-WROOM-1-N8',desc='MCU, WiFi + BLE, 8 MB flash')
usb={'A1':'GND','A12':'GND','B1':'GND','B12':'GND','S1':'GND','A4':'VBUS','A9':'VBUS','B4':'VBUS','B9':'VBUS',
     'A5':'CC1','B5':'CC2','A6':'USB_DP','B6':'USB_DP','A7':'USB_DN','B7':'USB_DN'}
part('J1','Connector:USB_C_Receptacle_USB2.0_16P','Connector_USB:USB_C_Receptacle_HRO_TYPE-C-31-M-12','USB-C',usb,(73.45,0.0),90,'C165948','HRO TYPE-C-31-M-12',desc='Charge + flash')
R('R1','5.1k','CC1','GND',(67.3,1.9),90,'C25905'); R('R2','5.1k','CC2','GND',(67.3,-2.4),90,'C25905')
# power path: USB -> diode -> VSYS ; battery -> P-FET -> VSYS (FET off while USB present)
part('D2','Device:D_Schottky','Diode_SMD:D_SOD-323','B5819WS',{'1':'VSYS','2':'VBUS'},(73.2,-8.0),90,'C191023','B5819WS')
part('Q1','Transistor_FET:AO3401A',P+'SOT-23','AO3401A',{'1':'VBUS','2':'VSYS','3':'VBAT'},(73.95,-12.5),90,'C15127','AO3401A')
R('R3','100k','VBUS','GND',(70.9,-6.1),180,'C25741')
# charger
part('U2','vbt:TP4056','Package_SO:HSOP-8-1EP_3.9x4.9mm_P1.27mm_EP2.41x3.1mm','TP4056',
     {'1':'GND','2':'PROG','3':'GND','4':'VBUS','5':'VBAT','8':'VBUS','9':'GND'},(69.5,-10.55),90,'C16581','TP4056 (ESOP-8)',desc='1-cell Li-ion charger, ~300 mA')
R('R4','3.9k','PROG','GND',(68.35,-6.1),180,'C51721')
C('C1','10uF','VBUS','GND',(74.95,-8.6),90,C0402,'C15525','10uF 6.3V X5R 0402')
C('C2','10uF','VBAT','GND',(63.5,16.75),0,C0402,'C15525','10uF 6.3V X5R 0402')
# switch / bench jumper / panel + battery wire pads
part('JP1','Jumper:SolderJumper_2_Open','Jumper:SolderJumper-2_P1.3mm_Open_RoundedPad1.0x1.5mm','BYPASS SW',{'1':'VSYS','2':'VSYS_SW'},(68.0,19.0),0,dnp=True,desc='Bridge to run without the panel switch')
part('J5','Connector_Generic:Conn_01x04','Connector_PinHeader_2.00mm:PinHeader_1x04_P2.00mm_Vertical','PANEL',{'1':'VSYS','2':'VSYS_SW','3':'IO0','4':'GND'},(61.5,13.0),90,dnp=True,desc='Wire pads: power switch (1-2), config button (3-4)')
part('J3','Connector_Generic:Conn_01x02','Connector_PinHeader_2.00mm:PinHeader_1x02_P2.00mm_Vertical','BATTERY',{'1':'VBAT','2':'GND'},(62.5,19.0),90,dnp=True,desc='Wire pads for the LiPo (+ then -)')
# 3.3 V LDO
part('U3','Regulator_Linear:AP2112K-3.3',P+'SOT-23-5','AP2112K-3.3',{'1':'VSYS_SW','2':'GND','3':'VSYS_SW','5':'+3V3'},(60.6,7.6),0,'C51118','AP2112K-3.3TRG1',desc='600 mA LDO')
C('C3','10uF','VSYS_SW','GND',(63.4,7.6),90,C0402,'C15525','10uF 6.3V X5R 0402')
C('C4','10uF','+3V3','GND',(64.6,7.6),90,C0402,'C15525','10uF 6.3V X5R 0402')
# 5 V boost for the encoder (E38S6G5 needs 5-24 V)
part('U4','Regulator_Switching:MT3608',P+'SOT-23-6','MT3608',{'1':'SW_BOOST','2':'GND','3':'FB_BOOST','4':'VSYS_SW','5':'VSYS_SW'},(67.8,8.0),0,'C84817','MT3608',desc='Boost to 5.1 V')
part('L1','Device:L','Inductor_SMD:L_Changjiang_FNR4018S','22uH',{'1':'VSYS_SW','2':'SW_BOOST'},(73.0,8.2),0,'C167219','FNR4018S220MT',desc='22 uH, 4x4x1.8 mm')
part('D1','Device:D_Schottky','Diode_SMD:D_SOD-123','B5819W',{'1':'+5V_ENC','2':'SW_BOOST'},(73.0,12.2),180,'C8598','B5819W')
R('R6','75k','+5V_ENC','FB_BOOST',(68.6,10.6),0,'C25799'); R('R7','10k','FB_BOOST','GND',(66.6,10.6),0,'C25744')
C('C6','10uF','VSYS_SW','GND',(64.4,10.4),0,C0402,'C15525','10uF 6.3V X5R 0402')
C('C7','22uF','+5V_ENC','GND',(73.4,14.6),0,C0805,'C45783','22uF 10V X5R 0805')
# encoder
part('J2','Connector_Generic:Conn_01x04','Connector_JST:JST_PH_B4B-PH-SM4-TB_1x04-1MP_P2.00mm_Vertical','ENCODER',{'1':'+5V_ENC','2':'GND','3':'ENC_A','4':'ENC_B'},(52.0,16.4),0,'C295747','JST B4B-PH-SM4-TB',desc='Encoder: 5V, GND, A, B')
R('R8','4.7k','ENC_A','+3V3',(54.0,10.4),0,'C25900'); R('R9','4.7k','ENC_B','+3V3',(56.0,10.4),0,'C25900')
# OLED (Qwiic / STEMMA QT pinout)
part('J4','Connector_Generic:Conn_01x04','Connector_JST:JST_SH_BM04B-SRSS-TB_1x04-1MP_P1.00mm_Vertical','OLED',{'1':'GND','2':'+3V3','3':'SDA','4':'SCL'},(49.0,8.6),0,'C160390','JST BM04B-SRSS-TB',desc='OLED: GND, 3V3, SDA, SCL (Qwiic order)')
# ESP32 support
C('C5','100nF','+3V3','GND',(46.2,-12.3),90,C0402,'C1525','100nF 0402')
C('C8','1uF','EN','GND',(46.2,-8.3),270,C0402,'C52923','1uF 0402')
R('R12','10k','EN','+3V3',(46.2,-10.3),270,'C25744')
C('C10','10uF','+3V3','GND',(46.2,-6.2),90,C0402,'C15525','10uF 6.3V X5R 0402')
R('R13','10k','IO0','+3V3',(62.0,10.4),0,'C25744')
part('SW1','Switch:SW_Push','Button_Switch_SMD:SW_SPST_B3U-1000P','BOOT',{'1':'IO0','2':'GND'},(55.7,7.5),0,'C231329','Omron B3U-1000P',desc='BOOT / config button')

BOARD=dict(x0=45.0,x1=75.7,y0=-20.7,y1=20.7,nx=70.7,ny=15.7)  # notches for lid screw posts at x>nx,|y|>ny
power_nets=['GND','VBUS','VBAT','VSYS','VSYS_SW','+3V3','+5V_ENC','SW_BOOST']
